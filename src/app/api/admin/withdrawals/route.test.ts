import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  getSessionUser: vi.fn(), findMany: vi.fn(), transaction: vi.fn(), queryRaw: vi.fn(),
  withdrawalFindUnique: vi.fn(), withdrawalUpdate: vi.fn(), ledgerCreate: vi.fn(),
  historyCreate: vi.fn(), auditCreate: vi.fn(),
}));
vi.mock("@/lib/auth/session", () => ({
  authPrisma: { withdrawal: { findMany: mocks.findMany }, $transaction: mocks.transaction },
  getSessionUser: mocks.getSessionUser, SESSION_COOKIE: "meu_vale_pix_session",
}));
vi.mock("@/lib/wallet/pix-key", () => ({
  maskPixKey: vi.fn(() => "pi***@example.com"),
}));
import { GET, POST } from "./route";

function request(body?: unknown, origin = "https://example.test") {
  return new NextRequest("https://example.test/api/admin/withdrawals", {
    ...(body === undefined ? {} : { method: "POST", headers: { origin, host: "example.test", "content-type": "application/json", cookie: "meu_vale_pix_session=session-token" }, body: JSON.stringify(body) }),
    ...(body === undefined ? { headers: { cookie: "meu_vale_pix_session=session-token" } } : {}),
  });
}
const withdrawal = {
  id: "withdrawal-1", userId: "player-1", amountCents: 2500, pixKey: "pix@example.com", pixKeyMasked: "pi***@example.com", holderName: "Joao da Silva",
  status: "PENDING", providerRef: null, reviewedById: null, createdAt: new Date("2026-01-01T00:00:00Z"),
  updatedAt: new Date("2026-01-01T00:00:00Z"), user: { username: "player" },
};
function tx() {
  return {
    $queryRawUnsafe: mocks.queryRaw,
    withdrawal: { findUnique: mocks.withdrawalFindUnique, update: mocks.withdrawalUpdate },
    ledgerEntry: { create: mocks.ledgerCreate },
    withdrawalStatusHistory: { create: mocks.historyCreate },
    auditEvent: { create: mocks.auditCreate },
  };
}
describe("admin withdrawals API", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getSessionUser.mockResolvedValue({ id: "admin-1", username: "admin", role: "ADMIN", status: "ACTIVE", mustChangePassword: false });
    mocks.findMany.mockResolvedValue([]);
    mocks.transaction.mockImplementation(async (callback) => callback(tx()));
    mocks.queryRaw.mockResolvedValue([{ id: "withdrawal-1" }]);
    mocks.withdrawalFindUnique.mockResolvedValue(withdrawal);
    mocks.withdrawalUpdate.mockImplementation(async ({ data }: { data: { status: string } }) => ({ ...withdrawal, status: data.status }));
    mocks.ledgerCreate.mockResolvedValue({});
    mocks.historyCreate.mockResolvedValue({});
    mocks.auditCreate.mockResolvedValue({});
  });

  it("requires an authenticated admin", async () => {
    mocks.getSessionUser.mockResolvedValue(null);
    expect((await GET(request())).status).toBe(401);
    mocks.getSessionUser.mockResolvedValue({ id: "player-1", role: "PLAYER", mustChangePassword: false });
    expect((await GET(request())).status).toBe(403);
  });

  it("loads only actionable withdrawals and does not query payment history", async () => {
    await GET(request());
    expect(mocks.findMany).toHaveBeenCalledTimes(1);
    expect(mocks.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { status: { in: ["PENDING", "APPROVED", "FAILED", "PROCESSING"] } },
      orderBy: { createdAt: "asc" },
    }));
    expect(mocks.findMany).not.toHaveBeenCalledWith(expect.objectContaining({
      where: { status: { in: ["PAID", "REJECTED"] } },
    }));
  });

  it("requires the dedicated confirmation endpoint for paid withdrawals", async () => {
    const response = await POST(request({
      withdrawalId: "withdrawal-1", action: "mark-paid", note: "Pagamento Pix confirmado manualmente",
    }));
    expect(response.status).toBe(400);
    expect(mocks.withdrawalUpdate).not.toHaveBeenCalled();
    expect(mocks.ledgerCreate).not.toHaveBeenCalled();
  });

  it("releases reserved balance when a pending withdrawal is rejected", async () => {
    const response = await POST(request({ withdrawalId: "withdrawal-1", action: "reject", note: "Chave Pix divergente" }));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ success: true, withdrawal: { status: "REJECTED", amountCents: 2500 } });
    expect(mocks.withdrawalUpdate).toHaveBeenCalledWith({ where: { id: "withdrawal-1" }, data: { status: "REJECTED", reviewedById: "admin-1" } });
    expect(mocks.ledgerCreate).toHaveBeenCalledWith({ data: expect.objectContaining({
      userId: "player-1", withdrawalId: "withdrawal-1", type: "WITHDRAWAL_RELEASE",
      amountCents: 2500, idempotencyKey: "withdrawal-release:withdrawal-1",
    }) });
    expect(mocks.historyCreate).toHaveBeenCalledWith({ data: expect.objectContaining({ fromStatus: "PENDING", toStatus: "REJECTED", actorId: "admin-1" }) });
    expect(mocks.auditCreate).toHaveBeenCalledWith({ data: expect.objectContaining({ action: "WITHDRAWAL_VALUE_RELEASED" }) });
  });

  it("does not allow rejection after a withdrawal has been paid", async () => {
    mocks.withdrawalFindUnique.mockResolvedValue({ ...withdrawal, status: "PAID" });
    const response = await POST(request({ withdrawalId: "withdrawal-1", action: "reject", note: "Rejeição tardia" }));
    expect(response.status).toBe(409);
    expect(mocks.withdrawalUpdate).not.toHaveBeenCalled();
    expect(mocks.ledgerCreate).not.toHaveBeenCalled();
  });

  it("rejects manual paid overrides even for closed withdrawals", async () => {
    mocks.withdrawalFindUnique.mockResolvedValue({ ...withdrawal, status: "PAID" });
    const response = await POST(request({ withdrawalId: "withdrawal-1", action: "mark-paid", note: "Pagamento Pix confirmado manualmente" }));
    expect(response.status).toBe(400);
    expect(mocks.withdrawalUpdate).not.toHaveBeenCalled();
    expect(mocks.ledgerCreate).not.toHaveBeenCalled();
    expect(mocks.auditCreate).not.toHaveBeenCalled();
  });

  it("accepts the public host behind a reverse proxy", async () => {
    const proxyRequest = new NextRequest("http://internal-service:3000/api/admin/withdrawals", {
      method: "POST",
      headers: {
        origin: "https://example.test",
        host: "example.test",
        cookie: "meu_vale_pix_session=session-token",
        "content-type": "application/json",
      },
      body: JSON.stringify({ withdrawalId: "withdrawal-1", action: "reject", note: "Chave Pix divergente" }),
    });
    expect((await POST(proxyRequest)).status).toBe(200);
  });

  it("rejects cross-origin actions", async () => {
    const response = await POST(request({ withdrawalId: "withdrawal-1", action: "reject", note: "Motivo suficiente" }, "https://attacker.test"));
    expect(response.status).toBe(403);
    expect(mocks.transaction).not.toHaveBeenCalled();
  });
});

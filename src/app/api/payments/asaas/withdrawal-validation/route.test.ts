import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  findAttempt: vi.fn(),
  updateAttempt: vi.fn(),
  auditCreate: vi.fn(),
}));

vi.mock("@/lib/auth/session", () => ({
  authPrisma: {
    couponPayoutTransferAttempt: {
      findUnique: mocks.findAttempt,
      updateMany: mocks.updateAttempt,
    },
    auditEvent: { create: mocks.auditCreate },
  },
}));
vi.mock("@/lib/wallet/store-pix-key", () => ({
  decryptStorePixKey: () => "customer@example.test",
}));

import { POST } from "./route";

describe("Asaas withdrawal validation webhook", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("ASAAS_WEBHOOK_TOKEN", "t".repeat(40));
    mocks.findAttempt.mockResolvedValue({
      id: "attempt-1",
      payoutId: "payout-1",
      attemptNumber: 1,
      status: "PROCESSING",
      amountCents: 2500,
      pixKeyCiphertext: "encrypted-key",
      pixKeyType: "EMAIL",
      authorizedAt: null,
      payout: { id: "payout-1", status: "PROCESSING", amountCents: 2500, provider: "ASAAS" },
    });
    mocks.updateAttempt.mockResolvedValue({ count: 1 });
    mocks.auditCreate.mockResolvedValue({});
  });

  function request(payload: unknown, token = "t".repeat(40)) {
    return new Request("https://example.test/api/payments/asaas/withdrawal-validation", {
      method: "POST",
      headers: { "content-type": "application/json", "asaas-access-token": token },
      body: JSON.stringify(payload),
    }) as never;
  }

  const payload = (overrides: Record<string, unknown> = {}) => ({
    type: "TRANSFER",
    transfer: {
      id: "transfer-1",
      status: "PENDING",
      value: 25,
      operationType: "PIX",
      bankAccount: { pixAddressKey: "customer@example.test" },
      ...overrides,
    },
  });

  it("approves only a registered transfer with matching amount and Pix destination", async () => {
    const response = await POST(request(payload()));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: "APPROVED" });
    expect(mocks.updateAttempt).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: "attempt-1", providerTransferId: "transfer-1", status: "PROCESSING", authorizedAt: null },
      data: expect.objectContaining({ authorizationReason: expect.stringContaining("chave Pix") }),
    }));
    expect(mocks.auditCreate).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ action: "ASAAS_WITHDRAWAL_VALIDATION_APPROVED" }),
    }));
  });

  it("refuses an amount mismatch", async () => {
    const response = await POST(request(payload({ value: 24.99 })));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(expect.objectContaining({ status: "REFUSED" }));
    expect(mocks.updateAttempt).not.toHaveBeenCalled();
  });

  it("refuses a destination mismatch", async () => {
    const response = await POST(request(payload({ bankAccount: { pixAddressKey: "wrong@example.test" } })));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(expect.objectContaining({ status: "REFUSED" }));
    expect(mocks.updateAttempt).not.toHaveBeenCalled();
  });

  it("asks Asaas to retry when the transfer is not linked yet", async () => {
    mocks.findAttempt.mockResolvedValueOnce(null);
    const response = await POST(request(payload()));
    expect(response.status).toBe(503);
    expect(await response.json()).toHaveProperty("error");
  });

  it("refuses an invalid token", async () => {
    const response = await POST(request(payload(), "invalid"));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(expect.objectContaining({ status: "REFUSED" }));
    expect(mocks.findAttempt).not.toHaveBeenCalled();
  });
});

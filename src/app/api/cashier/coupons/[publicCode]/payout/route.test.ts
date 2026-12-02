import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getSessionUser: vi.fn(),
  findCoupon: vi.fn(),
  findStore: vi.fn(),
  startPayout: vi.fn(),
}));

vi.mock("@/lib/auth/session", () => ({
  getSessionUser: mocks.getSessionUser,
  authPrisma: { coupon: { findFirst: mocks.findCoupon }, store: { findUnique: mocks.findStore } },
  SESSION_COOKIE: "session",
}));
vi.mock("@/modules/benefits/start-coupon-pix-payout", () => ({
  startCouponPixPayout: mocks.startPayout,
}));

import { POST } from "./route";
import { NextRequest } from "next/server";

describe("cashier coupon payout route", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getSessionUser.mockResolvedValue({
      id: "cashier-1", role: "CASHIER", status: "ACTIVE", mustChangePassword: false, storeId: "store-1",
    });
    mocks.findCoupon.mockResolvedValue({ id: "coupon-1" });
    mocks.findStore.mockResolvedValue({ status: "ACTIVE" });
    mocks.startPayout.mockResolvedValue({
      id: "payout-1", method: "GOODS", status: "PROCESSING", amountCents: 5000,
      pixKeyMasked: "••••••1234", providerStatus: "PENDING", requestedAt: new Date("2026-11-28T12:00:00Z"),
    });
  });

  function request(body: unknown, origin = "https://app.example.test") {
    return new NextRequest("https://app.example.test/api/cashier/coupons/abcdefghijklmnopqrstuvwx/payout", {
      method: "POST",
      headers: { "content-type": "application/json", host: "app.example.test", origin },
      body: JSON.stringify(body),
    });
  }

  it("starts the goods redemption only for the authenticated issuing store", async () => {
    const response = await POST(request({ method: "GOODS" }), {
      params: Promise.resolve({ publicCode: "abcdefghijklmnopqrstuvwx" }),
    });
    expect(response.status).toBe(202);
    expect(mocks.findStore).toHaveBeenCalledWith({ where: { id: "store-1" }, select: { status: true } });
    expect(mocks.findCoupon).toHaveBeenCalledWith({
      where: { publicCode: "abcdefghijklmnopqrstuvwx", storeId: "store-1" },
      select: { id: true },
    });
    expect(mocks.startPayout).toHaveBeenCalledWith({
      couponId: "coupon-1", storeId: "store-1", actorId: "cashier-1",
      kind: "CUSTOMER_REDEMPTION", method: "GOODS",
    });
    expect(await response.json()).toMatchObject({
      payout: { id: "payout-1", method: "GOODS", status: "PROCESSING" },
    });
  });

  it("rejects abandoned-prize store claims from the cashier endpoint", async () => {
    const response = await POST(request({ kind: "STORE_EXPIRED_CLAIM" }), {
      params: Promise.resolve({ publicCode: "abcdefghijklmnopqrstuvwx" }),
    });
    expect(response.status).toBe(400);
    expect(mocks.startPayout).not.toHaveBeenCalled();
  });

  it("starts the customer Pix redemption with the supplied key and key type", async () => {
    mocks.startPayout.mockResolvedValueOnce({
      id: "payout-2", method: "PIX", status: "PROCESSING", amountCents: 5000,
      pixKeyMasked: "cl***@example.test", providerStatus: "PENDING", requestedAt: null,
    });
    const response = await POST(request({
      method: "PIX",
      customerPix: { pixKey: "cliente@example.test", pixKeyType: "EMAIL" },
    }), { params: Promise.resolve({ publicCode: "abcdefghijklmnopqrstuvwx" }) });
    expect(response.status).toBe(202);
    expect(mocks.startPayout).toHaveBeenCalledWith({
      couponId: "coupon-1", storeId: "store-1", actorId: "cashier-1",
      kind: "CUSTOMER_REDEMPTION", method: "PIX",
      customerPix: { pixKey: "cliente@example.test", pixKeyType: "EMAIL" },
    });
  });

  it("returns a recoverable provider rejection with the Asaas reason", async () => {
    mocks.startPayout.mockRejectedValueOnce(new Error("COUPON_PAYOUT_PROVIDER_REJECTED"));
    const response = await POST(request({ method: "GOODS" }), {
      params: Promise.resolve({ publicCode: "abcdefghijklmnopqrstuvwx" }),
    });
    expect(response.status).toBe(422);
    expect(await response.json()).toMatchObject({
      error: "O Asaas recusou a transferência. A falha foi registrada e nenhum Pix foi criado. Atualize a situação e confira o saldo antes de tentar novamente.",
    });
  });

  it("rejects requests without same-origin protection", async () => {
    const response = await POST(request({ method: "GOODS" }, "https://attacker.example"), {
      params: Promise.resolve({ publicCode: "abcdefghijklmnopqrstuvwx" }),
    });
    expect(response.status).toBe(403);
    expect(mocks.getSessionUser).not.toHaveBeenCalled();
    expect(mocks.startPayout).not.toHaveBeenCalled();
  });

  it("rejects malformed redemption methods", async () => {
    const response = await POST(request({ method: "CASH" }), {
      params: Promise.resolve({ publicCode: "abcdefghijklmnopqrstuvwx" }),
    });
    expect(response.status).toBe(400);
    expect(mocks.startPayout).not.toHaveBeenCalled();
  });

  it("blocks payouts when the issuing store is inactive", async () => {
    mocks.findStore.mockResolvedValueOnce({ status: "BLOCKED" });
    const response = await POST(request({ method: "GOODS" }), {
      params: Promise.resolve({ publicCode: "abcdefghijklmnopqrstuvwx" }),
    });
    expect(response.status).toBe(403);
    expect(mocks.findCoupon).not.toHaveBeenCalled();
    expect(mocks.startPayout).not.toHaveBeenCalled();
  });

  it("does not disclose coupons from another store", async () => {
    mocks.findCoupon.mockResolvedValueOnce(null);
    const response = await POST(request({ method: "GOODS" }), {
      params: Promise.resolve({ publicCode: "abcdefghijklmnopqrstuvwx" }),
    });
    expect(response.status).toBe(404);
    expect(mocks.startPayout).not.toHaveBeenCalled();
  });
});

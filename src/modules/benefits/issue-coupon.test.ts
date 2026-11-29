import { describe, expect, it } from "vitest";
import { calculateAveragePurchaseCents, calculatePlatformFeeCents, chooseDistinct, resolvePlatformCommissionRate } from "./issue-coupon";


describe("resolvePlatformCommissionRate", () => {
  const config = { version: 1 as const, ratesBasisPoints: [1000, 900, 800, 700, 600, 500, 400, 300, 200] };

  it("selects the correct global rate at every band boundary", () => {
    expect(resolvePlatformCommissionRate(100, config)).toBe(1000);
    expect(resolvePlatformCommissionRate(2000, config)).toBe(1000);
    expect(resolvePlatformCommissionRate(2001, config)).toBe(900);
    expect(resolvePlatformCommissionRate(5000, config)).toBe(900);
    expect(resolvePlatformCommissionRate(5001, config)).toBe(800);
    expect(resolvePlatformCommissionRate(10000, config)).toBe(800);
    expect(resolvePlatformCommissionRate(10001, config)).toBe(700);
    expect(resolvePlatformCommissionRate(20000, config)).toBe(700);
    expect(resolvePlatformCommissionRate(20001, config)).toBe(600);
    expect(resolvePlatformCommissionRate(40000, config)).toBe(600);
    expect(resolvePlatformCommissionRate(40001, config)).toBe(500);
    expect(resolvePlatformCommissionRate(60000, config)).toBe(500);
    expect(resolvePlatformCommissionRate(60001, config)).toBe(400);
    expect(resolvePlatformCommissionRate(80000, config)).toBe(400);
    expect(resolvePlatformCommissionRate(80001, config)).toBe(300);
    expect(resolvePlatformCommissionRate(100000, config)).toBe(300);
    expect(resolvePlatformCommissionRate(100001, config)).toBe(200);
    expect(resolvePlatformCommissionRate(2_147_483_647, config)).toBe(200);
  });

  it("rejects purchases below R$1 and incomplete or invalid global tables", () => {
    expect(() => resolvePlatformCommissionRate(99, config)).toThrow("COUPON_PLATFORM_COMMISSION_NOT_CONFIGURED");
    expect(() => resolvePlatformCommissionRate(100, { version: 1, ratesBasisPoints: [1000] })).toThrow("COUPON_PLATFORM_COMMISSION_NOT_CONFIGURED");
    expect(() => resolvePlatformCommissionRate(100, { version: 1, ratesBasisPoints: [0, 900, 800, 700, 600, 500, 400, 300, 200] })).toThrow("COUPON_PLATFORM_COMMISSION_NOT_CONFIGURED");
  });
});

describe("calculatePlatformFeeCents", () => {
  it("calculates the configured percentage in cents", () => {
    expect(calculatePlatformFeeCents(10000, 500)).toBe(500);
    expect(calculatePlatformFeeCents(12345, 250)).toBe(309);
  });

  it("rounds half up to the nearest cent", () => {
    expect(calculatePlatformFeeCents(1, 5000)).toBe(1);
    expect(calculatePlatformFeeCents(1, 4999)).toBe(0);
  });

  it("supports percentages above 100 percent when the configured fee fits the database integer", () => {
    expect(calculatePlatformFeeCents(10000, 15000)).toBe(15000);
  });

  it("rejects a fee that exceeds the database integer range", () => {
    expect(() => calculatePlatformFeeCents(2_147_483_647, 2_147_483_647))
      .toThrow("COUPON_PLATFORM_FEE_OUT_OF_RANGE");
  });
});


describe("chooseDistinct coupon winners", () => {
  it("selects the requested number of distinct coupons without replacement", () => {
    const members = Array.from({ length: 100 }, (_, index) => ({ id: String(index) }));
    const winners = chooseDistinct(members, 3);
    expect(winners).toHaveLength(3);
    expect(new Set(winners.map((winner) => winner.id)).size).toBe(3);
    expect(winners.every((winner) => members.some((member) => member.id === winner.id))).toBe(true);
  });

  it("rejects winner counts outside the batch size", () => {
    expect(() => chooseDistinct([{ id: "only" }], 2)).toThrow("COUPON_DRAW_WINNER_COUNT_INVALID");
    expect(() => chooseDistinct([{ id: "only" }], 0)).toThrow("COUPON_DRAW_WINNER_COUNT_INVALID");
  });
});

describe("calculateAveragePurchaseCents", () => {
  it("calculates the arithmetic mean from different purchase amounts", () => {
    expect(calculateAveragePurchaseCents([5000, 2500, 7500])).toEqual({
      totalPurchaseAmountCents: 15000n,
      averagePurchaseAmountCents: 5000,
    });
  });

  it("rounds half-cent averages half up to a cent", () => {
    expect(calculateAveragePurchaseCents([100, 101]).averagePurchaseAmountCents).toBe(101);
    expect(calculateAveragePurchaseCents([100, 102]).averagePurchaseAmountCents).toBe(101);
  });

  it("rejects empty, zero, negative, unsafe, and out-of-range purchases", () => {
    expect(() => calculateAveragePurchaseCents([])).toThrow("COUPON_BATCH_AVERAGE_INPUT_INVALID");
    expect(() => calculateAveragePurchaseCents([0])).toThrow("COUPON_BATCH_AVERAGE_INPUT_INVALID");
    expect(() => calculateAveragePurchaseCents([-1])).toThrow("COUPON_BATCH_AVERAGE_INPUT_INVALID");
    expect(() => calculateAveragePurchaseCents([Number.MAX_SAFE_INTEGER])).toThrow("COUPON_BATCH_AVERAGE_INPUT_INVALID");
  });
});

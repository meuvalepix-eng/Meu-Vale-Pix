import { describe, expect, it } from "vitest";
import { calculatePrizeAllocationCents, calculatePlatformFeeCents, chooseDistinct, resolveStoreCommissionRate } from "./issue-coupon";


describe("resolveStoreCommissionRate", () => {
  it("uses the same configured store rate for purchases of any value from R$1 upward", () => {
    expect(resolveStoreCommissionRate(100, 500)).toBe(500);
    expect(resolveStoreCommissionRate(2000, 500)).toBe(500);
    expect(resolveStoreCommissionRate(5000, 500)).toBe(500);
    expect(resolveStoreCommissionRate(100001, 500)).toBe(500);
    expect(resolveStoreCommissionRate(2_147_483_647, 500)).toBe(500);
  });

  it("rejects purchases below R$1 and missing or invalid store rates", () => {
    expect(() => resolveStoreCommissionRate(99, 500)).toThrow("COUPON_STORE_COMMISSION_NOT_CONFIGURED");
    expect(() => resolveStoreCommissionRate(100, 0)).toThrow("COUPON_STORE_COMMISSION_NOT_CONFIGURED");
    expect(() => resolveStoreCommissionRate(100, 10001)).toThrow("COUPON_STORE_COMMISSION_NOT_CONFIGURED");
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

describe("calculatePrizeAllocationCents", () => {
  it("reserves half of commissions and divides equally between the bank and drawn winners", () => {
    expect(calculatePrizeAllocationCents(20_000n, 1)).toEqual({
      totalCommissionCents: 20_000n, prizePoolCents: 10_000n, platformShareCents: 10_000n,
      bankReservedCents: 5_000n, prizePerWinnerCents: 5_000,
    });
    expect(calculatePrizeAllocationCents(20_000n, 2).prizePerWinnerCents).toBe(3_333);
    expect(calculatePrizeAllocationCents(20_000n, 2).bankReservedCents).toBe(3_334n);
    expect(calculatePrizeAllocationCents(20_000n, 3).prizePerWinnerCents).toBe(2_500);
  });
  it("assigns all integer-division remainder to the bank", () => {
    const a = calculatePrizeAllocationCents(20_007n, 2);
    expect(a.prizePoolCents).toBe(10_003n);
    expect(a.platformShareCents).toBe(10_004n);
    expect(a.prizePerWinnerCents).toBe(3_334);
    expect(a.bankReservedCents).toBe(3_335n);
    expect(a.bankReservedCents + 2n * BigInt(a.prizePerWinnerCents)).toBe(a.prizePoolCents);
  });
  it("rejects insufficient funds and invalid input", () => {
    expect(() => calculatePrizeAllocationCents(0n, 1)).toThrow("COUPON_BATCH_PRIZE_POOL_INSUFFICIENT");
    expect(() => calculatePrizeAllocationCents(3n, 1)).toThrow("COUPON_BATCH_PRIZE_POOL_INSUFFICIENT");
    expect(() => calculatePrizeAllocationCents(-1n, 1)).toThrow("COUPON_PRIZE_ALLOCATION_INPUT_INVALID");
    expect(() => calculatePrizeAllocationCents(100n, 0)).toThrow("COUPON_PRIZE_ALLOCATION_INPUT_INVALID");
  });
});

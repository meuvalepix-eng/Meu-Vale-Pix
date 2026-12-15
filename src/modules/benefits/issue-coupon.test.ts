import { describe, expect, it } from "vitest";
import { calculateCouponAllocationCents, calculatePrizeAllocationCents, chooseDistinct, formatLuckyNumber } from "./issue-coupon";


describe("calculateCouponAllocationCents", () => {
  it("splits each coupon 25% to store, 25% to platform and 50% to prize", () => {
    expect(calculateCouponAllocationCents(300)).toEqual({
      grossCents: 300n, storeShareCents: 75n, platformShareCents: 75n,
      prizeShareCents: 150n, ruleVersion: 1,
    });
    expect(calculateCouponAllocationCents(10000)).toEqual({
      grossCents: 10000n, storeShareCents: 2500n, platformShareCents: 2500n,
      prizeShareCents: 5000n, ruleVersion: 1,
    });
  });
  it("preserves every cent for fractional percentage results", () => {
    const allocation = calculateCouponAllocationCents(101);
    expect(allocation.storeShareCents + allocation.platformShareCents + allocation.prizeShareCents).toBe(allocation.grossCents);
  });
  it("rejects invalid amounts", () => {
    expect(() => calculateCouponAllocationCents(0)).toThrow("COUPON_ALLOCATION_INPUT_INVALID");
    expect(() => calculateCouponAllocationCents(-1)).toThrow("COUPON_ALLOCATION_INPUT_INVALID");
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
  it("distributes the prize pool among winners and preserves the existing reserve", () => {
    expect(calculatePrizeAllocationCents(20_000n, 1)).toEqual({
      totalCommissionCents: 20_000n, prizePoolCents: 20_000n, platformShareCents: 0n,
      bankReservedCents: 10_000n, prizePerWinnerCents: 10_000,
    });
    expect(calculatePrizeAllocationCents(20_000n, 2).prizePerWinnerCents).toBe(6_666);
    expect(calculatePrizeAllocationCents(20_000n, 2).bankReservedCents).toBe(6_668n);
    expect(calculatePrizeAllocationCents(20_000n, 3).prizePerWinnerCents).toBe(5_000);
  });
  it("assigns all integer-division remainder to the bank", () => {
    const a = calculatePrizeAllocationCents(20_008n, 2);
    expect(a.prizePoolCents).toBe(20_008n);
    expect(a.platformShareCents).toBe(0n);
    expect(a.prizePerWinnerCents).toBe(6_669);
    expect(a.bankReservedCents).toBe(6_670n);
    expect(a.bankReservedCents + 2n * BigInt(a.prizePerWinnerCents)).toBe(a.prizePoolCents);
  });
  it("rejects insufficient funds and invalid input", () => {
    expect(() => calculatePrizeAllocationCents(0n, 1)).toThrow("COUPON_BATCH_PRIZE_POOL_INSUFFICIENT");
    expect(() => calculatePrizeAllocationCents(1n, 1)).toThrow("COUPON_BATCH_PRIZE_POOL_INSUFFICIENT");
    expect(() => calculatePrizeAllocationCents(-1n, 1)).toThrow("COUPON_PRIZE_ALLOCATION_INPUT_INVALID");
    expect(() => calculatePrizeAllocationCents(100n, 0)).toThrow("COUPON_PRIZE_ALLOCATION_INPUT_INVALID");
  });
});

describe("formatLuckyNumber", () => {
  it("pads from one according to the configured batch size", () => {
    expect(formatLuckyNumber(1, 100)).toBe("001");
    expect(formatLuckyNumber(2, 250)).toBe("002");
    expect(formatLuckyNumber(500, 500)).toBe("500");
    expect(formatLuckyNumber(1, 1000)).toBe("0001");
    expect(formatLuckyNumber(1000, 1000)).toBe("1000");
  });

  it("rejects numbers outside the immutable batch range", () => {
    expect(() => formatLuckyNumber(0, 100)).toThrow("COUPON_LUCKY_NUMBER_INVALID");
    expect(() => formatLuckyNumber(101, 100)).toThrow("COUPON_LUCKY_NUMBER_INVALID");
    expect(() => formatLuckyNumber(1, 0)).toThrow("COUPON_LUCKY_NUMBER_INVALID");
  });
});

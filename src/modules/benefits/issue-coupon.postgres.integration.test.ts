import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { authPrisma } from "@/lib/auth/session";
import { issueCoupon } from "./issue-coupon";

const enabled = process.env.RUN_POSTGRES_INTEGRATION === "1";
const suite = enabled ? describe : describe.skip;

suite("PostgreSQL coupon issuance load and concurrency", () => {
  const databaseUrl = process.env.DATABASE_URL ?? "";
  if (enabled) {
    if (!databaseUrl) throw new Error("DATABASE_URL is required for coupon load integration tests");
    const parsed = new URL(databaseUrl);
    if (!["localhost", "127.0.0.1", "::1", "postgres"].includes(parsed.hostname)
      || parsed.pathname.replace(/^\//, "").split("?")[0] !== "meuvalepix_test") {
      throw new Error("Refusing to run coupon load tests outside local meuvalepix_test");
    }
  }

  const suffix = randomUUID();
  const storeIds: string[] = [];
  const loadTestStoreIds: string[] = [];
  const userIds: string[] = [];
  const sharedStoreIds: string[] = [];
  const sharedBatchIds: string[] = [];
  let priorSharedConfig: { batchSize: number; winnersPerBatch: number; version: number; updatedById: string | null } | null | undefined;

  beforeAll(async () => {
    await authPrisma.$connect();
  });

  afterAll(async () => {
    if (storeIds.length) {
      await authPrisma.coupon.deleteMany({ where: { storeId: { in: storeIds } } });
      await authPrisma.couponBatch.deleteMany({ where: { storeId: { in: storeIds } } });
      await authPrisma.couponQueueState.deleteMany({ where: { storeId: { in: storeIds } } });
      await authPrisma.store.deleteMany({ where: { id: { in: storeIds } } });
    }
    if (sharedBatchIds.length) await authPrisma.couponBatch.deleteMany({ where: { id: { in: sharedBatchIds } } });
    if (sharedStoreIds.length) {
      await authPrisma.coupon.deleteMany({ where: { storeId: { in: sharedStoreIds } } });
      await authPrisma.store.deleteMany({ where: { id: { in: sharedStoreIds } } });
    }
    if (sharedBatchIds.length || sharedStoreIds.length) {
      await authPrisma.couponQueueState.updateMany({ where: { id: "global" }, data: { currentBatchId: null, currentBatchSequence: 1, currentBatchCount: 0, nextBatchSequence: 1 } });
      if (priorSharedConfig === null) await authPrisma.couponDrawConfig.deleteMany({ where: { id: "global" } });
      else if (priorSharedConfig) await authPrisma.couponDrawConfig.upsert({ where: { id: "global" }, create: { id: "global", ...priorSharedConfig }, update: priorSharedConfig });
    }
    if (userIds.length) {
      await authPrisma.auditEvent.deleteMany({ where: { actorId: { in: userIds } } });
      await authPrisma.user.deleteMany({ where: { id: { in: userIds } } });
    }
    await authPrisma.$disconnect();
  });

  it("applies the store's flat commission and accepts R$1 purchases", async () => {
    const adminId = `it-store-rate-admin-${suffix}`;
    const cashierId = `it-store-rate-cashier-${suffix}`;
    userIds.push(adminId, cashierId);
    await authPrisma.user.create({ data: { id: adminId, username: adminId, passwordHash: "integration-test", role: "STORE_ADMIN" } });
    const store = await authPrisma.store.create({ data: { name: "Per Store Commission Integration Store", adminUserId: adminId, commissionRateBasisPoints: 500 } });
    storeIds.push(store.id);
    await authPrisma.user.create({ data: { id: cashierId, username: cashierId, passwordHash: "integration-test", role: "CASHIER", storeId: store.id } });

    const minimum = await issueCoupon({ issuedById: cashierId, idempotencyKey: `it-store-rate-minimum-${suffix}`, purchaseAmountCents: 100 });
    expect(minimum.coupon.purchaseAmountCents).toBe(100);
    expect(minimum.coupon.commissionRateBasisPoints).toBe(500);
    expect(minimum.coupon.platformFeeCents).toBe(5);

    const largerPurchase = await issueCoupon({ issuedById: cashierId, idempotencyKey: `it-store-rate-second-${suffix}`, purchaseAmountCents: 5000 });
    expect(largerPurchase.coupon.commissionRateBasisPoints).toBe(500);
    expect(largerPurchase.coupon.platformFeeCents).toBe(250);

    await authPrisma.store.update({
      where: { id: store.id },
      data: { commissionRateBasisPoints: 800 },
    });
    const afterRateChange = await issueCoupon({
      issuedById: cashierId,
      idempotencyKey: `it-store-rate-updated-${suffix}`,
      purchaseAmountCents: 5000,
    });
    expect(largerPurchase.coupon.commissionRateBasisPoints).toBe(500);
    expect(afterRateChange.coupon.commissionRateBasisPoints).toBe(800);
    expect(afterRateChange.coupon.platformFeeCents).toBe(400);
  });

  it("does not reserve billing slots for a 0.01% fee rounded to zero cents", async () => {
    const adminId = `it-zero-fee-admin-${suffix}`;
    const cashierId = `it-zero-fee-cashier-${suffix}`;
    userIds.push(adminId, cashierId);
    await authPrisma.user.create({ data: { id: adminId, username: adminId, passwordHash: "integration-test", role: "STORE_ADMIN" } });
    const store = await authPrisma.store.create({
      data: {
        name: "Zero Fee Billing Counter Integration Store",
        adminUserId: adminId,
        commissionRateBasisPoints: 1,
        couponLimit: 1,
        couponBatchSize: 100,
      },
    });
    storeIds.push(store.id);
    await authPrisma.user.create({ data: { id: cashierId, username: cashierId, passwordHash: "integration-test", role: "CASHIER", storeId: store.id } });

    const zeroFee = await issueCoupon({ issuedById: cashierId, idempotencyKey: `it-zero-fee-${suffix}`, purchaseAmountCents: 100 });
    expect(zeroFee.coupon.platformFeeCents).toBe(0);
    expect(await authPrisma.store.findUniqueOrThrow({ where: { id: store.id } }).then((item) => item.outstandingCouponCount)).toBe(0);

    const billable = await issueCoupon({ issuedById: cashierId, idempotencyKey: `it-billable-${suffix}`, purchaseAmountCents: 10_000 });
    expect(billable.coupon.platformFeeCents).toBe(1);
    expect(await authPrisma.store.findUniqueOrThrow({ where: { id: store.id } }).then((item) => item.outstandingCouponCount)).toBe(1);
    await expect(issueCoupon({ issuedById: cashierId, idempotencyKey: `it-billable-next-${suffix}`, purchaseAmountCents: 10_000 }))
      .rejects.toThrow("COUPON_STORE_BILLING_LIMIT_REACHED");
  });

  it("serializes several terminals competing for the final billing slots of the same store", async () => {
    const adminId = `it-same-store-admin-${suffix}`;
    userIds.push(adminId);
    await authPrisma.user.create({ data: { id: adminId, username: adminId, passwordHash: "integration-test", role: "STORE_ADMIN" } });
    const store = await authPrisma.store.create({
      data: {
        name: "Same Store Terminal Concurrency Integration Store",
        adminUserId: adminId,
        commissionRateBasisPoints: 500,

        couponLimit: 10,
        couponBatchSize: 100,
      },
    });
    storeIds.push(store.id);
    // Four physical terminals share the same single CASHIER account for this store.
    const cashierId = `it-same-store-cashier-${suffix}`;
    userIds.push(cashierId);
    await authPrisma.user.create({ data: { id: cashierId, username: cashierId, passwordHash: "integration-test", role: "CASHIER", storeId: store.id } });

    const results = await Promise.allSettled(Array.from({ length: 40 }, (_, index) =>
      issueCoupon({
        issuedById: cashierId,
        idempotencyKey: `it-same-store-race-${suffix}-${index}`,
        purchaseAmountCents: 3000,
      })
    ));
    const issued = results.filter((result) => result.status === "fulfilled");
    const rejected = results.filter((result) => result.status === "rejected");
    expect(issued).toHaveLength(10);
    expect(rejected).toHaveLength(30);
    expect(rejected.every((result) => result.status === "rejected" && result.reason instanceof Error
      && result.reason.message === "COUPON_STORE_BILLING_LIMIT_REACHED")).toBe(true);
    const state = await authPrisma.couponQueueState.findUniqueOrThrow({ where: { id: store.id } });
    expect(state.currentBatchCount).toBe(10);
    expect(await authPrisma.coupon.count({ where: { storeId: store.id } })).toBe(10);
    expect(await authPrisma.store.findUniqueOrThrow({ where: { id: store.id } }).then((item) => item.outstandingCouponCount)).toBe(10);
  });

  it("keeps an open batch unchanged and applies edited store rules to the next batch", async () => {
    const adminId = `it-rules-admin-${suffix}`;
    const cashierId = `it-rules-cashier-${suffix}`;
    userIds.push(adminId, cashierId);
    await authPrisma.user.create({ data: { id: adminId, username: adminId, passwordHash: "integration-test", role: "STORE_ADMIN" } });
    const store = await authPrisma.store.create({
      data: {
        name: "Per Store Draw Rules Integration Store",
        adminUserId: adminId,
        commissionRateBasisPoints: 400,
        couponBatchSize: 2,
        couponWinnersPerBatch: 1,
      },
    });
    storeIds.push(store.id);
    await authPrisma.user.create({ data: { id: cashierId, username: cashierId, passwordHash: "integration-test", role: "CASHIER", storeId: store.id } });

    const first = await issueCoupon({ issuedById: cashierId, idempotencyKey: `it-rules-first-${suffix}`, purchaseAmountCents: 1000 });
    expect(first.batch?.batchSize).toBe(2);
    expect(first.batch?.winnersPerBatch).toBe(1);

    await authPrisma.store.update({
      where: { id: store.id },
      data: { couponBatchSize: 3, couponWinnersPerBatch: 2, couponDrawRuleVersion: { increment: 1 } },
    });

    const second = await issueCoupon({ issuedById: cashierId, idempotencyKey: `it-rules-second-${suffix}`, purchaseAmountCents: 2000 });
    expect(second.batch?.status).toBe("DRAWN");
    expect(second.batch?.batchSize).toBe(2);
    expect(second.batch?.winnersPerBatch).toBe(1);
    expect(await authPrisma.coupon.count({ where: { batchId: first.batch!.id, status: "WINNER" } })).toBe(1);

    const nextQueue = await authPrisma.couponQueueState.findUniqueOrThrow({ where: { id: store.id } });
    const nextBatch = await authPrisma.couponBatch.findUniqueOrThrow({ where: { id: nextQueue.currentBatchId! } });
    expect(nextBatch.batchSize).toBe(3);
    expect(nextBatch.winnersPerBatch).toBe(2);
    expect(nextBatch.ruleVersion).toBe(2);

    for (let index = 0; index < 3; index += 1) {
      await issueCoupon({
        issuedById: cashierId,
        idempotencyKey: `it-rules-next-${suffix}-${index}`,
        purchaseAmountCents: 3000 + index,
      });
    }
    expect(await authPrisma.coupon.count({ where: { batchId: nextBatch.id, status: "WINNER" } })).toBe(2);
  });

  it("mixes coupons from shared stores and divides all commissions between bank and winners", async () => {
    const previousQueue = await authPrisma.couponQueueState.findUnique({ where: { id: "global" } });
    expect(previousQueue?.currentBatchId ?? null).toBeNull();
    priorSharedConfig = await authPrisma.couponDrawConfig.findUnique({ where: { id: "global" } }).then((value) => value
      ? { batchSize: value.batchSize, winnersPerBatch: value.winnersPerBatch, version: value.version, updatedById: value.updatedById }
      : null);
    await authPrisma.couponDrawConfig.upsert({
      where: { id: "global" },
      create: { id: "global", batchSize: 4, winnersPerBatch: 2, version: 1 },
      update: { batchSize: 4, winnersPerBatch: 2, version: { increment: 1 } },
    });

    const storeAndCashier: Array<{ storeId: string; cashierId: string }> = [];
    for (let index = 0; index < 2; index += 1) {
      const adminId = `it-shared-admin-${suffix}-${index}`;
      const cashierId = `it-shared-cashier-${suffix}-${index}`;
      userIds.push(adminId, cashierId);
      await authPrisma.user.create({ data: { id: adminId, username: adminId, passwordHash: "integration-test", role: "STORE_ADMIN" } });
      const store = await authPrisma.store.create({
        data: {
          name: `Shared Queue Integration Store ${index}`,
          adminUserId: adminId,
          commissionRateBasisPoints: index === 0 ? 500 : 1000,
          couponDrawMode: "SHARED",
          couponBatchSize: null,
          couponWinnersPerBatch: null,
        },
      });
      storeIds.push(store.id);
      sharedStoreIds.push(store.id);
      await authPrisma.user.create({ data: { id: cashierId, username: cashierId, passwordHash: "integration-test", role: "CASHIER", storeId: store.id } });
      storeAndCashier.push({ storeId: store.id, cashierId });
    }

    const amounts = [1000, 3000, 5000, 9000];
    const results = [];
    for (let index = 0; index < amounts.length; index += 1) {
      if (index === 1) {
        await authPrisma.couponDrawConfig.update({
          where: { id: "global" },
          data: { batchSize: 5, winnersPerBatch: 1, version: { increment: 1 } },
        });
      }
      const origin = storeAndCashier[index % storeAndCashier.length]!;
      results.push(await issueCoupon({
        issuedById: origin.cashierId,
        idempotencyKey: `it-shared-queue-${suffix}-${index}`,
        purchaseAmountCents: amounts[index]!,
      }));
    }

    const completed = results[3]!;
    expect(completed.batch?.status).toBe("DRAWN");
    expect(completed.batch?.batchSize).toBe(4);
    expect(completed.batch?.winnersPerBatch).toBe(2);
    expect(completed.batch?.prizePerWinnerCents).toBe(500);
    sharedBatchIds.push(completed.batch!.id);

    const members = await authPrisma.coupon.findMany({
      where: { batchId: completed.batch!.id },
      select: { storeId: true, status: true, purchaseAmountCents: true, commissionRateBasisPoints: true, platformFeeCents: true },
    });
    expect(members).toHaveLength(4);
    expect(new Set(members.map((member) => member.storeId))).toEqual(new Set(sharedStoreIds));
    expect(members.filter((member) => member.status === "WINNER")).toHaveLength(2);
    expect(members.map((member) => member.commissionRateBasisPoints).sort((left, right) => left - right)).toEqual([500, 500, 1000, 1000]);
    const totalCommissions = members.reduce((total, member) => total + BigInt(member.platformFeeCents), 0n);
    expect(totalCommissions).toBe(1_500n);
    const drawnSnapshot = await authPrisma.couponBatch.findUniqueOrThrow({ where: { id: completed.batch!.id } });
    expect(drawnSnapshot.totalCommissionCents).toBe(totalCommissions);
    expect(drawnSnapshot.prizePoolCents).toBe(totalCommissions);
    expect(drawnSnapshot.platformShareCents).toBe(0n);
    expect(drawnSnapshot.bankReservedCents).toBe(500n);
    expect(drawnSnapshot.prizePerWinnerCents).toBe(500);
    expect(drawnSnapshot.prizeRuleVersion).toBe(2);

    const queue = await authPrisma.couponQueueState.findUniqueOrThrow({ where: { id: "global" } });
    const nextBatch = await authPrisma.couponBatch.findUniqueOrThrow({ where: { id: queue.currentBatchId! } });
    sharedBatchIds.push(nextBatch.id);
    expect(nextBatch.storeId).toBeNull();
    expect(nextBatch.batchSize).toBe(5);
    expect(nextBatch.winnersPerBatch).toBe(1);
    expect(nextBatch.ruleVersion).toBe(2);
  });

  it("issues 1,000 coupons concurrently across 20 independent stores without duplicates or lost slots", async () => {
    const cashiers: Array<{ id: string; storeId: string }> = [];

    for (let index = 0; index < 20; index += 1) {
      const adminId = `it-coupon-admin-${suffix}-${index}`;
      const cashierId = `it-coupon-cashier-${suffix}-${index}`;
      userIds.push(adminId, cashierId);
      await authPrisma.user.create({
        data: {
          id: adminId,
          username: `it-coupon-admin-${suffix}-${index}`,
          passwordHash: "integration-test",
          role: "STORE_ADMIN",
        },
      });
      const store = await authPrisma.store.create({
        data: {
          name: `Integration Coupon Store ${index}`,
          adminUserId: adminId,
          commissionRateBasisPoints: 1000,
          couponLimit: 100,
        },
      });
      storeIds.push(store.id);
      loadTestStoreIds.push(store.id);
      await authPrisma.user.create({
        data: {
          id: cashierId,
          username: `it-coupon-cashier-${suffix}-${index}`,
          passwordHash: "integration-test",
          role: "CASHIER",
          storeId: store.id,
        },
      });
      cashiers.push({ id: cashierId, storeId: store.id });
    }

    const jobs = Array.from({ length: 1000 }, (_, index) => {
      const cashier = cashiers[index % cashiers.length]!;
      return issueCoupon({
        issuedById: cashier.id,
        idempotencyKey: `it-coupon-load-${suffix}-${index}`,
        purchaseAmountCents: 3000,
      });
    });
    // Keep pressure bounded to the 20 independent store actors. Launching all
    // 1,000 transactions at once only exhausts the test database connection
    // pool before transactions can start; it does not exercise useful queue
    // concurrency. Each wave still races across all stores.
    const results: PromiseSettledResult<Awaited<ReturnType<typeof issueCoupon>>>[] = [];
    for (let offset = 0; offset < jobs.length; offset += cashiers.length) {
      const wave = await Promise.allSettled(jobs.slice(offset, offset + cashiers.length));
      results.push(...wave);
    }
    const failures = results.filter((result) => result.status === "rejected");
    expect(failures, failures.map((result) => String((result as PromiseRejectedResult).reason)).join("\n")).toHaveLength(0);

    const issued = results.map((result) => (result as PromiseFulfilledResult<Awaited<ReturnType<typeof issueCoupon>>>).value);
    expect(issued).toHaveLength(1000);
    expect(new Set(issued.map((result) => result.coupon.id)).size).toBe(1000);
    expect(new Set(issued.map((result) => result.coupon.publicCode)).size).toBe(1000);

    const stores = await authPrisma.store.findMany({
      where: { id: { in: loadTestStoreIds } },
      select: { outstandingCouponCount: true },
    });
    expect(stores).toHaveLength(20);
    expect(stores.every((store) => store.outstandingCouponCount === 50)).toBe(true);

    const testBatches = await authPrisma.couponBatch.findMany({
      where: { coupons: { some: { storeId: { in: loadTestStoreIds } } } },
      select: {
        id: true,
        storeId: true,
        status: true,
        batchSize: true,
        winnersPerBatch: true,
        totalCommissionCents: true,
        prizePoolCents: true,
        platformShareCents: true,
        bankReservedCents: true,
        prizePerWinnerCents: true,
        prizeRuleVersion: true,
        _count: { select: { coupons: true } },
      },
    });
    expect(testBatches.length).toBeGreaterThanOrEqual(20);
    for (const batch of testBatches) {
      expect(batch.storeId).not.toBeNull();
      const batchCoupons = await authPrisma.coupon.findMany({
        where: { batchId: batch.id },
        select: { storeId: true, purchaseAmountCents: true, platformFeeCents: true },
      });
      expect(new Set(batchCoupons.map((coupon) => coupon.storeId)).size).toBe(1);
      expect(batchCoupons.every((coupon) => coupon.storeId === batch.storeId)).toBe(true);
      if (batch.status === "DRAWN") {
        expect(batch._count.coupons).toBe(batch.batchSize);
        expect(await authPrisma.coupon.count({ where: { batchId: batch.id, status: "WINNER" } })).toBe(batch.winnersPerBatch);
        const commissionTotal = batchCoupons.reduce((total, coupon) => total + BigInt(coupon.platformFeeCents), 0n);
        const prizePool = commissionTotal;
        const perRecipient = prizePool / BigInt(batch.winnersPerBatch + 1);
        const bankReserve = prizePool - perRecipient * BigInt(batch.winnersPerBatch);
        expect(batch.totalCommissionCents).toBe(commissionTotal);
        expect(batch.prizePoolCents).toBe(prizePool);
        expect(batch.platformShareCents).toBe(0n);
        expect(batch.bankReservedCents).toBe(bankReserve);
        expect(batch.prizePerWinnerCents).toBe(Number(perRecipient));
        expect(batch.prizeRuleVersion).toBe(2);
      } else {
        expect(batch._count.coupons).toBeLessThan(batch.batchSize);
        expect(await authPrisma.coupon.count({ where: { batchId: batch.id, status: "WINNER" } })).toBe(0);
        expect(batch.prizePerWinnerCents).toBeNull();
      }
    }

    const duplicate = await issueCoupon({
      issuedById: cashiers[0]!.id,
      idempotencyKey: `it-coupon-load-${suffix}-0`,
      purchaseAmountCents: 1000,
    });
    expect(duplicate.replayed).toBe(true);
    expect(await authPrisma.coupon.count({ where: { storeId: { in: loadTestStoreIds } } })).toBe(1000);
  }, 180_000);
});

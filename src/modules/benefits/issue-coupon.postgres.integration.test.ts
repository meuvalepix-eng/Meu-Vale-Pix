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
  let initialQueue: {
    currentBatchId: string | null;
    currentBatchSequence: number;
    currentBatchCount: number;
    nextBatchSequence: number;
  } | null = null;
  let initialBatch: { id: string; sequenceNumber: number; status: "OPEN" | "DRAWN"; completedAt: Date | null } | null = null;
  let initialMembers: Array<{ id: string; status: "ACTIVE" | "WINNER" | "REDEEMED" | "EXPIRED" | "STORE_CLAIMABLE" | "STORE_REDEEMED"; drawnAt: Date | null; customerRedemptionDeadline: Date | null }> = [];
  let initialCommissionSetting: string | null = null;

  beforeAll(async () => {
    await authPrisma.$connect();
    const settingKey = "coupon.platform.commission.bands.v1";
    const previousSetting = await authPrisma.setting.findUnique({ where: { key: settingKey } });
    initialCommissionSetting = previousSetting?.value ?? null;
    await authPrisma.setting.upsert({
      where: { key: settingKey },
      create: { key: settingKey, value: JSON.stringify({ version: 1, ratesBasisPoints: [1000, 900, 800, 700, 600, 500, 400, 300, 200] }) },
      update: { value: JSON.stringify({ version: 1, ratesBasisPoints: [1, 400, 300, 200, 100, 50, 25] }) },
    });
    const queue = await authPrisma.couponQueueState.findUniqueOrThrow({ where: { id: "global" } });
    initialQueue = {
      currentBatchId: queue.currentBatchId,
      currentBatchSequence: queue.currentBatchSequence,
      currentBatchCount: queue.currentBatchCount,
      nextBatchSequence: queue.nextBatchSequence,
    };
    if (!queue.currentBatchId) throw new Error("Global coupon queue has no active batch");
    const batch = await authPrisma.couponBatch.findUniqueOrThrow({ where: { id: queue.currentBatchId } });
    initialBatch = {
      id: batch.id,
      sequenceNumber: batch.sequenceNumber,
      status: batch.status,
      completedAt: batch.completedAt,
    };
    initialMembers = await authPrisma.coupon.findMany({
      where: { batchId: batch.id },
      select: { id: true, status: true, drawnAt: true, customerRedemptionDeadline: true },
    });
  });

  afterAll(async () => {
    if (storeIds.length && initialQueue && initialBatch) {
      await authPrisma.coupon.deleteMany({ where: { storeId: { in: storeIds } } });
      await authPrisma.couponBatch.deleteMany({ where: { storeId: { in: storeIds } } });
      await authPrisma.couponQueueState.deleteMany({ where: { storeId: { in: storeIds } } });
      await authPrisma.couponQueueState.update({
        where: { id: "global" },
        data: initialQueue,
      });
      await authPrisma.couponBatch.update({
        where: { id: initialBatch.id },
        data: { status: initialBatch.status, completedAt: initialBatch.completedAt },
      });
      for (const member of initialMembers) {
        await authPrisma.coupon.update({
          where: { id: member.id },
          data: {
            status: member.status,
            drawnAt: member.drawnAt,
            customerRedemptionDeadline: member.customerRedemptionDeadline,
          },
        });
      }
      await authPrisma.store.deleteMany({ where: { id: { in: storeIds } } });
    }
    if (userIds.length) {
      await authPrisma.auditEvent.deleteMany({ where: { actorId: { in: userIds } } });
      await authPrisma.user.deleteMany({ where: { id: { in: userIds } } });
    }
    if (initialCommissionSetting === null) {
      await authPrisma.setting.deleteMany({ where: { key: "coupon.platform.commission.bands.v1" } });
    } else {
      await authPrisma.setting.update({ where: { key: "coupon.platform.commission.bands.v1" }, data: { value: initialCommissionSetting } });
    }
    await authPrisma.$disconnect();
  });

  it("uses the same global progressive commission for every store and accepts R$1 purchases", async () => {
    const adminId = `it-global-rate-admin-${suffix}`;
    const cashierId = `it-global-rate-cashier-${suffix}`;
    userIds.push(adminId, cashierId);
    await authPrisma.user.create({ data: { id: adminId, username: adminId, passwordHash: "integration-test", role: "STORE_ADMIN" } });
    const store = await authPrisma.store.create({ data: { name: "Global Commission Integration Store", adminUserId: adminId, commissionRateBasisPoints: 9900, minimumPurchaseAmountCents: 50000 } });
    storeIds.push(store.id);
    await authPrisma.user.create({ data: { id: cashierId, username: cashierId, passwordHash: "integration-test", role: "CASHIER", storeId: store.id } });

    const minimum = await issueCoupon({ issuedById: cashierId, idempotencyKey: `it-global-rate-minimum-${suffix}`, purchaseAmountCents: 100 });
    expect(minimum.coupon.purchaseAmountCents).toBe(100);
    expect(minimum.coupon.minimumPurchaseAmountCents).toBe(0);
    expect(minimum.coupon.commissionRateBasisPoints).toBe(1);
    expect(minimum.coupon.platformFeeCents).toBe(0);

    const secondBand = await issueCoupon({ issuedById: cashierId, idempotencyKey: `it-global-rate-second-${suffix}`, purchaseAmountCents: 5000 });
    expect(secondBand.coupon.commissionRateBasisPoints).toBe(400);
    expect(secondBand.coupon.platformFeeCents).toBe(200);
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
        minimumPurchaseAmountCents: 1,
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
    expect(billable.coupon.platformFeeCents).toBe(300);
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
        minimumPurchaseAmountCents: 1,
        couponLimit: 10,
        couponBatchSize: 100,
      },
    });
    storeIds.push(store.id);
    const cashiers = await Promise.all(Array.from({ length: 4 }, async (_, index) => {
      const id = `it-same-store-cashier-${suffix}-${index}`;
      userIds.push(id);
      await authPrisma.user.create({ data: { id, username: id, passwordHash: "integration-test", role: "CASHIER", storeId: store.id } });
      return id;
    }));

    const results = await Promise.allSettled(Array.from({ length: 40 }, (_, index) =>
      issueCoupon({
        issuedById: cashiers[index % cashiers.length]!,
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
        minimumPurchaseAmountCents: 100,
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
        totalPurchaseAmountCents: true,
        averagePurchaseAmountCents: true,
        _count: { select: { coupons: true } },
      },
    });
    expect(testBatches.length).toBeGreaterThanOrEqual(20);
    for (const batch of testBatches) {
      expect(batch.storeId).not.toBeNull();
      const batchCoupons = await authPrisma.coupon.findMany({
        where: { batchId: batch.id },
        select: { storeId: true, purchaseAmountCents: true },
      });
      expect(new Set(batchCoupons.map((coupon) => coupon.storeId)).size).toBe(1);
      expect(batchCoupons.every((coupon) => coupon.storeId === batch.storeId)).toBe(true);
      if (batch.status === "DRAWN") {
        expect(batch._count.coupons).toBe(batch.batchSize);
        expect(await authPrisma.coupon.count({ where: { batchId: batch.id, status: "WINNER" } })).toBe(batch.winnersPerBatch);
        const sum = batchCoupons.reduce((total, coupon) => total + BigInt(coupon.purchaseAmountCents), 0n);
        const avg = Number((sum + BigInt(Math.floor(batchCoupons.length / 2))) / BigInt(batchCoupons.length));
        expect(batch.totalPurchaseAmountCents).toBe(sum);
        expect(batch.averagePurchaseAmountCents).toBe(avg);
      } else {
        expect(batch._count.coupons).toBeLessThan(batch.batchSize);
        expect(await authPrisma.coupon.count({ where: { batchId: batch.id, status: "WINNER" } })).toBe(0);
        expect(batch.averagePurchaseAmountCents).toBeNull();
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

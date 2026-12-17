import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { authPrisma } from "@/lib/auth/session";
import {
  issueCoupon,
  reconcileGlobalCouponQueueCounter,
  updateGlobalCouponDrawConfig,
  updateCouponProductDrawConfig,
} from "./issue-coupon";

const enabled = process.env.RUN_POSTGRES_INTEGRATION === "1";
const suite = enabled ? describe : describe.skip;

suite("PostgreSQL global coupon draw queue", () => {
  const databaseUrl = process.env.DATABASE_URL ?? "";
  if (enabled) {
    if (!databaseUrl) throw new Error("DATABASE_URL is required for coupon queue integration tests");
    const parsed = new URL(databaseUrl);
    if (!["localhost", "127.0.0.1", "::1", "postgres"].includes(parsed.hostname)
      || parsed.pathname.replace(/^\//, "").split("?")[0] !== "meuvalepix_test") {
      throw new Error("Refusing to run coupon queue tests outside local meuvalepix_test");
    }
  }

  const suffix = randomUUID();
  const storeIds: string[] = [];
  const userIds: string[] = [];
  let previousConfig: {
    productKey: "PRODUCT_A" | "PRODUCT_B"; priceCents: number; active: boolean;
    batchSize: number; winnersPerBatch: number; version: number; updatedById: string | null;
  } | null | undefined;
  let previousQueue: {
    id: string; productKey: "PRODUCT_A" | "PRODUCT_B"; storeId: string | null; currentBatchId: string | null;
    currentBatchSequence: number; currentBatchCount: number; nextBatchSequence: number;
  } | null | undefined;
  let previousGlobalBatchIds: string[] = [];
  let previousProductBConfig: { id: string; productKey: "PRODUCT_A" | "PRODUCT_B"; priceCents: number; active: boolean; batchSize: number; winnersPerBatch: number; version: number; updatedById: string | null } | null | undefined;
  let previousProductBQueue: { id: string; productKey: "PRODUCT_A" | "PRODUCT_B"; storeId: string | null; currentBatchId: string | null; currentBatchSequence: number; currentBatchCount: number; nextBatchSequence: number } | null | undefined;

  async function createStore(label: string, rate = 1000) {
    const adminId = `it-global-admin-${suffix}-${label}`;
    const cashierId = `it-global-cashier-${suffix}-${label}`;
    userIds.push(adminId, cashierId);
    await authPrisma.user.create({
      data: { id: adminId, username: adminId, passwordHash: "integration-test", role: "STORE_ADMIN" },
    });
    const store = await authPrisma.store.create({
      data: { name: `Global Queue ${label} ${suffix}`, adminUserId: adminId, commissionRateBasisPoints: rate },
    });
    storeIds.push(store.id);
    await authPrisma.user.create({
      data: { id: cashierId, username: cashierId, passwordHash: "integration-test", role: "CASHIER", storeId: store.id },
    });
    return { store, cashierId, adminId };
  }

  async function setConfig(actorId: string, batchSize: number, winnersPerBatch: number) {
    return updateGlobalCouponDrawConfig({ actorId, batchSize, winnersPerBatch });
  }

  async function setProductConfig(actorId: string, productKey: "PRODUCT_A" | "PRODUCT_B", batchSize: number, winnersPerBatch: number, priceCents: number, active = true) {
    return updateCouponProductDrawConfig({ actorId, productKey, batchSize, winnersPerBatch, priceCents, active });
  }

  async function prepareBatch(actorId: string, batchSize: number, winnersPerBatch: number) {
    let queue = await authPrisma.couponQueueState.findUnique({ where: { id: "global" } });
    if (queue?.currentBatchId) {
      const current = await authPrisma.couponBatch.findUniqueOrThrow({ where: { id: queue.currentBatchId } });
      const actualCount = await authPrisma.coupon.count({ where: { batchId: current.id } });
      if (actualCount > 0) {
        const store = await authPrisma.store.findUniqueOrThrow({ where: { adminUserId: actorId } });
        const cashier = await authPrisma.user.findFirstOrThrow({ where: { storeId: store.id, role: "CASHIER" } });
        for (let index = actualCount; index < current.batchSize; index += 1) {
          await issue(cashier.id, `prepare-finish-${current.id}-${index}`);
        }
        queue = await authPrisma.couponQueueState.findUniqueOrThrow({ where: { id: "global" } });
      }
      if (queue.currentBatchId) {
        const emptyBatch = await authPrisma.couponBatch.findUniqueOrThrow({ where: { id: queue.currentBatchId } });
        const emptyCount = await authPrisma.coupon.count({ where: { batchId: emptyBatch.id } });
        if (emptyCount !== 0) throw new Error("Test preparation expected an empty next batch");
        await authPrisma.couponBatch.delete({ where: { id: emptyBatch.id } });
        await authPrisma.couponQueueState.update({ where: { id: "global" }, data: {
          currentBatchId: null, currentBatchCount: 0,
          nextBatchSequence: queue.currentBatchSequence,
        } });
      }
    }
    await setConfig(actorId, batchSize, winnersPerBatch);
    return currentGlobalBatch();
  }

  async function issue(cashierId: string, key: string, amount = 3000, productKey: "PRODUCT_A" | "PRODUCT_B" = "PRODUCT_A") {
    return issueCoupon({
      issuedById: cashierId,
      idempotencyKey: `it-global-${suffix}-${key}`,
      purchaseAmountCents: amount,
      productKey,
    });
  }

  async function currentGlobalBatch() {
    const queue = await authPrisma.couponQueueState.findUniqueOrThrow({ where: { id: "global" } });
    if (!queue.currentBatchId) throw new Error("Global queue has no current batch");
    const batch = await authPrisma.couponBatch.findUniqueOrThrow({ where: { id: queue.currentBatchId } });
    return { queue, batch };
  }

  beforeAll(async () => {
    await authPrisma.$connect();
    previousConfig = await authPrisma.couponDrawConfig.findUnique({ where: { id: "global" } }).then((value) => value
      ? { productKey: value.productKey, priceCents: value.priceCents, active: value.active, batchSize: value.batchSize, winnersPerBatch: value.winnersPerBatch, version: value.version, updatedById: value.updatedById }
      : null);
    previousProductBConfig = await authPrisma.couponDrawConfig.findUnique({ where: { id: "product-b" } }).then((value) => value ? { id: value.id, productKey: value.productKey, priceCents: value.priceCents, active: value.active, batchSize: value.batchSize, winnersPerBatch: value.winnersPerBatch, version: value.version, updatedById: value.updatedById } : null);
    previousProductBQueue = await authPrisma.couponQueueState.findUnique({ where: { id: "product-b" } }).then((value) => value ? { id: value.id, productKey: value.productKey, storeId: value.storeId, currentBatchId: value.currentBatchId, currentBatchSequence: value.currentBatchSequence, currentBatchCount: value.currentBatchCount, nextBatchSequence: value.nextBatchSequence } : null);
    previousQueue = await authPrisma.couponQueueState.findUnique({ where: { id: "global" } }).then((value) => value
      ? {
        id: value.id, productKey: value.productKey, storeId: value.storeId, currentBatchId: value.currentBatchId,
        currentBatchSequence: value.currentBatchSequence, currentBatchCount: value.currentBatchCount,
        nextBatchSequence: value.nextBatchSequence,
      }
      : null);
    previousGlobalBatchIds = (await authPrisma.couponBatch.findMany({
      where: { storeId: null }, select: { id: true },
    })).map((batch) => batch.id);

    if (previousProductBQueue?.currentBatchId || (previousProductBQueue?.currentBatchCount ?? 0) !== 0) throw new Error("Product B queue must be empty before isolated integration tests");
    if (previousQueue?.currentBatchId || (previousQueue?.currentBatchCount ?? 0) !== 0) {
      throw new Error("Global queue must be empty before isolated integration tests");
    }
    const existingGlobalCoupons = await authPrisma.coupon.count({ where: { batch: { storeId: null } } });
    if (existingGlobalCoupons !== 0) {
      throw new Error("Global queue already contains coupons; refusing to modify shared test data");
    }
  });

  afterAll(async () => {
    const createdGlobalBatches = await authPrisma.couponBatch.findMany({
      where: { storeId: null, id: { notIn: previousGlobalBatchIds } },
      select: { id: true },
    });
    const createdBatchIds = createdGlobalBatches.map((batch) => batch.id);
    if (storeIds.length) {
      await authPrisma.coupon.deleteMany({ where: { storeId: { in: storeIds } } });
    }
    if (createdBatchIds.length) {
      await authPrisma.auditEvent.deleteMany({ where: { entityId: { in: createdBatchIds } } });
      await authPrisma.coupon.deleteMany({ where: { batchId: { in: createdBatchIds } } });
      await authPrisma.couponBatch.deleteMany({ where: { id: { in: createdBatchIds } } });
    }
    if (previousQueue === null) {
      await authPrisma.couponQueueState.deleteMany({ where: { id: "global" } });
    } else if (previousQueue) {
      await authPrisma.couponQueueState.upsert({
        where: { id: "global" },
        create: previousQueue,
        update: {
          productKey: previousQueue.productKey,
          storeId: previousQueue.storeId,
          currentBatchId: previousQueue.currentBatchId,
          currentBatchSequence: previousQueue.currentBatchSequence,
          currentBatchCount: previousQueue.currentBatchCount,
          nextBatchSequence: previousQueue.nextBatchSequence,
        },
      });
    }
    if (previousProductBQueue === null) await authPrisma.couponQueueState.deleteMany({ where: { id: "product-b" } });
    else if (previousProductBQueue) await authPrisma.couponQueueState.upsert({ where: { id: "product-b" }, create: previousProductBQueue, update: { productKey: previousProductBQueue.productKey, storeId: previousProductBQueue.storeId, currentBatchId: previousProductBQueue.currentBatchId, currentBatchSequence: previousProductBQueue.currentBatchSequence, currentBatchCount: previousProductBQueue.currentBatchCount, nextBatchSequence: previousProductBQueue.nextBatchSequence } });
    if (previousProductBConfig === null) await authPrisma.couponDrawConfig.deleteMany({ where: { id: "product-b" } });
    else if (previousProductBConfig) await authPrisma.couponDrawConfig.upsert({ where: { id: "product-b" }, create: previousProductBConfig, update: { productKey: previousProductBConfig.productKey, priceCents: previousProductBConfig.priceCents, active: previousProductBConfig.active, batchSize: previousProductBConfig.batchSize, winnersPerBatch: previousProductBConfig.winnersPerBatch, version: previousProductBConfig.version, updatedById: previousProductBConfig.updatedById } });
    if (previousConfig === null) {
      await authPrisma.couponDrawConfig.deleteMany({ where: { id: "global" } });
    } else if (previousConfig) {
      await authPrisma.couponDrawConfig.upsert({
        where: { id: "global" },
        create: { id: "global", ...previousConfig },
        update: previousConfig,
      });
    }
    if (userIds.length) {
      await authPrisma.auditEvent.deleteMany({ where: { actorId: { in: userIds } } });
    }
    // Stores reference their administrator user, so remove test stores before users.
    if (storeIds.length) await authPrisma.store.deleteMany({ where: { id: { in: storeIds } } });
    if (userIds.length) {
      await authPrisma.user.deleteMany({ where: { id: { in: userIds } } });
    }
    await authPrisma.$disconnect();
  });

  it("uses one continuous queue across stores and calculates prizes from every real member", async () => {
    const first = await createStore("shared-a", 500);
    const second = await createStore("shared-b", 1000);
    await prepareBatch(first.adminId, 4, 2);

    const amounts = [1000, 3000, 5000, 9000];
    const results = [];
    for (let index = 0; index < amounts.length; index += 1) {
      const origin = index % 2 === 0 ? first : second;
      results.push(await issue(origin.cashierId, `shared-${index}`, amounts[index]!));
    }

    const drawn = results[3]!;
    expect(drawn.batch?.status).toBe("DRAWN");
    expect(drawn.batch?.batchSize).toBe(4);
    expect(drawn.batch?.winnersPerBatch).toBe(2);
    const members = await authPrisma.coupon.findMany({
      where: { batchId: drawn.batch!.id },
      select: { storeId: true, status: true, commissionRateBasisPoints: true, platformFeeCents: true },
    });
    expect(members).toHaveLength(4);
    expect(new Set(members.map((member) => member.storeId))).toEqual(new Set([first.store.id, second.store.id]));
    expect(members.filter((member) => member.status === "WINNER")).toHaveLength(2);
    const commissionTotal = members.reduce((sum, member) => sum + BigInt(member.platformFeeCents), 0n);
    const snapshot = await authPrisma.couponBatch.findUniqueOrThrow({ where: { id: drawn.batch!.id } });
    expect(snapshot.totalCommissionCents).toBe(commissionTotal);
    expect(snapshot.prizePoolCents).toBe(commissionTotal);
    expect(snapshot.platformShareCents).toBe(0n);
    expect(snapshot.bankReservedCents! + BigInt(snapshot.prizePerWinnerCents!) * 2n).toBe(commissionTotal);
    expect(snapshot.prizeRuleVersion).toBe(2);

    const { queue, batch: next } = await currentGlobalBatch();
    expect(queue.currentBatchCount).toBe(0);
    expect(next.storeId).toBeNull();
    expect(next.batchSize).toBe(4);
  });

  it("applies an increased group size only after the current group closes", async () => {
    const store = await createStore("increase");
    await prepareBatch(store.adminId, 5, 2);
    const first = await issue(store.cashierId, "increase-1");
    await issue(store.cashierId, "increase-2");
    const openId = first.batch!.id;

    await setConfig(store.adminId, 7, 2);
    const { batch } = await currentGlobalBatch();
    expect(batch.id).toBe(openId);
    expect(batch.batchSize).toBe(5);

    for (let index = 0; index < 3; index += 1) await issue(store.cashierId, `increase-more-${index}`);
    const closed = await authPrisma.couponBatch.findUniqueOrThrow({ where: { id: openId } });
    expect(closed.status).toBe("DRAWN");
    expect(await authPrisma.coupon.count({ where: { batchId: openId } })).toBe(5);
    expect((await currentGlobalBatch()).batch.batchSize).toBe(7);
  });

  it("applies a decreased group size only to the next group without drawing early", async () => {
    const store = await createStore("decrease");
    await prepareBatch(store.adminId, 8, 2);
    const issued = [];
    for (let index = 0; index < 5; index += 1) issued.push(await issue(store.cashierId, `decrease-${index}`));
    const activeBatchId = issued[0]!.batch!.id;

    await setConfig(store.adminId, 4, 2);
    const stillOpen = await authPrisma.couponBatch.findUniqueOrThrow({ where: { id: activeBatchId } });
    expect(stillOpen.status).toBe("OPEN");
    expect(stillOpen.batchSize).toBe(8);
    for (let index = 0; index < 3; index += 1) await issue(store.cashierId, `decrease-finish-${index}`);
    const closed = await authPrisma.couponBatch.findUniqueOrThrow({ where: { id: activeBatchId } });
    expect(closed.status).toBe("DRAWN");
    expect(closed.batchSize).toBe(8);
    expect(await authPrisma.coupon.count({ where: { batchId: activeBatchId } })).toBe(8);
    expect(await authPrisma.coupon.count({ where: { batchId: activeBatchId, status: "WINNER" } })).toBe(2);
    const { queue, batch: next } = await currentGlobalBatch();
    expect(queue.currentBatchCount).toBe(0);
    expect(next.batchSize).toBe(4);
  });

  it("keeps an open group immutable through repeated configuration changes", async () => {
    const store = await createStore("repeated");
    await prepareBatch(store.adminId, 10, 2);
    for (let index = 0; index < 3; index += 1) await issue(store.cashierId, `repeated-${index}`);
    const { batch: original } = await currentGlobalBatch();

    await setConfig(store.adminId, 8, 2);
    await setConfig(store.adminId, 6, 2);
    await setConfig(store.adminId, 2, 1);
    const unchanged = await authPrisma.couponBatch.findUniqueOrThrow({ where: { id: original.id } });
    expect(unchanged.status).toBe("OPEN");
    expect(unchanged.batchSize).toBe(10);
    expect(unchanged.winnersPerBatch).toBe(2);

    for (let index = 0; index < 7; index += 1) await issue(store.cashierId, `repeated-finish-${index}`);
    const closed = await authPrisma.couponBatch.findUniqueOrThrow({ where: { id: original.id } });
    expect(closed.status).toBe("DRAWN");
    expect(closed.batchSize).toBe(10);
    expect(await authPrisma.coupon.count({ where: { batchId: original.id } })).toBe(10);
    expect(await authPrisma.coupon.count({ where: { batchId: original.id, status: "WINNER" } })).toBe(2);
    expect((await currentGlobalBatch()).batch.batchSize).toBe(2);
  });

  it("audits and blocks counter divergence, then reconciles only the counter", async () => {
    const store = await createStore("divergence");
    await prepareBatch(store.adminId, 6, 2);
    await issue(store.cashierId, "divergence-1");
    await issue(store.cashierId, "divergence-2");
    const { queue, batch } = await currentGlobalBatch();
    await authPrisma.couponQueueState.update({
      where: { id: "global" }, data: { currentBatchCount: queue.currentBatchCount + 1 },
    });

    await expect(setConfig(store.adminId, 7, 2)).rejects.toThrow("COUPON_QUEUE_COUNTER_DIVERGENCE");
    await expect(issue(store.cashierId, "divergence-blocked")).rejects.toThrow("COUPON_QUEUE_COUNTER_DIVERGENCE");
    expect(await authPrisma.auditEvent.count({
      where: { action: "COUPON_QUEUE_COUNTER_DIVERGENCE", entityId: batch.id },
    })).toBeGreaterThanOrEqual(2);
    expect(await authPrisma.coupon.count({ where: { batchId: batch.id } })).toBe(2);

    const reconciled = await reconcileGlobalCouponQueueCounter(store.adminId);
    expect(reconciled.reconciledCount).toBe(2);
    expect(reconciled.previousCount).toBe(3);
    const queueAfter = await authPrisma.couponQueueState.findUniqueOrThrow({ where: { id: "global" } });
    expect(queueAfter.currentBatchCount).toBe(2);
    expect(await authPrisma.coupon.count({ where: { batchId: batch.id } })).toBe(2);
    expect(await authPrisma.auditEvent.count({
      where: { action: "COUPON_QUEUE_COUNTER_RECONCILED", entityId: batch.id, actorId: store.adminId },
    })).toBe(1);
    await issue(store.cashierId, "divergence-after-reconcile");
    expect((await currentGlobalBatch()).queue.currentBatchCount).toBe(3);
  });

  it("serializes concurrent issuance across stores without duplicate or omitted coupons", async () => {
    // Finish any preceding partial batch with a dedicated setup store so
    // preparation coupons cannot be counted as part of the concurrent cohort.
    const preparationStore = await createStore("race-preparation");
    await prepareBatch(preparationStore.adminId, 25, 5);
    const stores = [];
    for (let index = 0; index < 5; index += 1) stores.push(await createStore(`race-${index}`));
    const results = [];
    for (let offset = 0; offset < 25; offset += stores.length) {
      const wave = await Promise.all(stores.map((store, index) =>
        issue(store.cashierId, `race-${offset + index}`),
      ));
      results.push(...wave);
    }
    const coupons = results.map((result) => result.coupon);
    expect(new Set(coupons.map((coupon) => coupon.id)).size).toBe(25);
    expect(new Set(coupons.map((coupon) => coupon.publicCode)).size).toBe(25);

    const all = await authPrisma.coupon.findMany({
      where: { storeId: { in: stores.map((item) => item.store.id) } },
      select: { id: true, batchId: true },
    });
    expect(all).toHaveLength(25);
    expect(new Set(all.map((coupon) => coupon.id))).toEqual(new Set(coupons.map((coupon) => coupon.id)));
    const completedBatchId = coupons[0]!.batchId;
    expect(completedBatchId).toBeTruthy();
    expect(coupons.every((coupon) => coupon.batchId === completedBatchId)).toBe(true);
    const completedBatch = await authPrisma.couponBatch.findUniqueOrThrow({
      where: { id: completedBatchId! },
    });
    expect(completedBatch.status).toBe("DRAWN");
    expect(completedBatch.batchSize).toBe(25);
    expect(await authPrisma.coupon.count({ where: { batchId: completedBatchId! } })).toBe(25);
    const { queue, batch: nextBatch } = await currentGlobalBatch();
    expect(queue.currentBatchCount).toBe(0);
    expect(nextBatch.id).not.toBe(completedBatchId);
  });

  it("keeps Product A and Product B queues independent while stores share each product queue", async () => {
    const first = await createStore("two-products-a");
    const second = await createStore("two-products-b");
    await prepareBatch(first.adminId, 3, 1);
    await setProductConfig(second.adminId, "PRODUCT_B", 2, 1, 1000, true);

    const a1 = await issue(first.cashierId, "two-products-a1", 3000, "PRODUCT_A");
    const b1 = await issue(second.cashierId, "two-products-b1", 3000, "PRODUCT_B");
    await setProductConfig(first.adminId, "PRODUCT_B", 4, 1, 1200, false);
    await expect(issue(first.cashierId, "two-products-b2", 3000, "PRODUCT_B")).rejects.toThrow("COUPON_PRODUCT_INACTIVE");
    expect((await authPrisma.couponQueueState.findUniqueOrThrow({ where: { id: "product-b" } })).currentBatchCount).toBe(1);
    await setProductConfig(first.adminId, "PRODUCT_B", 4, 1, 1200, true);
    const a2 = await issue(second.cashierId, "two-products-a2", 3000, "PRODUCT_A");
    const b2 = await issue(first.cashierId, "two-products-b2", 3000, "PRODUCT_B");

    expect(b2.batch?.status).toBe("DRAWN");
    expect(b1.coupon.productKey).toBe("PRODUCT_B");
    expect(b2.coupon.productKey).toBe("PRODUCT_B");
    expect(await authPrisma.coupon.count({ where: { batchId: b1.batch!.id, productKey: "PRODUCT_B" } })).toBe(2);
    const bQueue = await authPrisma.couponQueueState.findUniqueOrThrow({ where: { id: "product-b" } });
    const bNext = await authPrisma.couponBatch.findUniqueOrThrow({ where: { id: bQueue.currentBatchId! } });
    expect(bNext.batchSize).toBe(4);
    expect(bNext.priceCents).toBe(1200);

    const aQueue = await authPrisma.couponQueueState.findUniqueOrThrow({ where: { id: "global" } });
    expect(aQueue.currentBatchCount).toBe(2);
    expect(aQueue.currentBatchId).toBe(a1.batch!.id);
    expect(a2.batch?.status).toBe("OPEN");
    const a3 = await issue(first.cashierId, "two-products-a3", 3000, "PRODUCT_A");
    expect(a3.batch?.status).toBe("DRAWN");
    expect(a3.coupon.productKey).toBe("PRODUCT_A");
    expect(await authPrisma.coupon.count({ where: { batchId: a1.batch!.id, productKey: "PRODUCT_A" } })).toBe(3);
  });

  it("closes both product queues independently under concurrent issuance", async () => {
    const productAStore = await createStore("parallel-product-a");
    const productBStore = await createStore("parallel-product-b");
    const productAInitial = await prepareBatch(productAStore.adminId, 2, 1);
    const productAExpectedNextSequence = productAInitial.batch.sequenceNumber + 1;
    const productBQueueBeforeReset = await authPrisma.couponQueueState.findUnique({ where: { id: "product-b" } });
    if (productBQueueBeforeReset && productBQueueBeforeReset.currentBatchId) {
      const currentProductBBatch = await authPrisma.couponBatch.findUniqueOrThrow({ where: { id: productBQueueBeforeReset.currentBatchId } });
      const memberCount = await authPrisma.coupon.count({ where: { batchId: currentProductBBatch.id } });
      if (memberCount !== 0) throw new Error("Product B queue must be empty before isolated concurrent test");
      await authPrisma.couponBatch.delete({ where: { id: currentProductBBatch.id } });
      await authPrisma.couponQueueState.update({ where: { id: "product-b" }, data: {
        currentBatchId: null, currentBatchCount: 0, nextBatchSequence: productBQueueBeforeReset.currentBatchSequence,
      } });
    }
    await setProductConfig(productBStore.adminId, "PRODUCT_B", 2, 1, 1000, true);
    const productBInitialQueue = await authPrisma.couponQueueState.findUniqueOrThrow({ where: { id: "product-b" } });
    const productBInitialBatch = await authPrisma.couponBatch.findUniqueOrThrow({ where: { id: productBInitialQueue.currentBatchId! } });
    const productBExpectedNextSequence = productBInitialBatch.sequenceNumber + 1;

    const firstWave = await Promise.all([
      issue(productAStore.cashierId, "parallel-a-1", 3000, "PRODUCT_A"),
      issue(productBStore.cashierId, "parallel-b-1", 3000, "PRODUCT_B"),
    ]);
    expect(firstWave[0]!.batch?.status).toBe("OPEN");
    expect(firstWave[1]!.batch?.status).toBe("OPEN");

    const secondWave = await Promise.all([
      issue(productBStore.cashierId, "parallel-b-2", 3000, "PRODUCT_B"),
      issue(productAStore.cashierId, "parallel-a-2", 3000, "PRODUCT_A"),
    ]);
    expect(secondWave[0]!.batch?.status).toBe("DRAWN");
    expect(secondWave[1]!.batch?.status).toBe("DRAWN");
    expect(secondWave[0]!.coupon.productKey).toBe("PRODUCT_B");
    expect(secondWave[1]!.coupon.productKey).toBe("PRODUCT_A");

    const productAQueue = await authPrisma.couponQueueState.findUniqueOrThrow({ where: { id: "global" } });
    const productBQueue = await authPrisma.couponQueueState.findUniqueOrThrow({ where: { id: "product-b" } });
    expect(productAQueue.currentBatchCount).toBe(0);
    expect(productBQueue.currentBatchCount).toBe(0);
    const [productABatch, productBBatch] = await Promise.all([
      authPrisma.couponBatch.findUniqueOrThrow({ where: { id: productAQueue.currentBatchId! } }),
      authPrisma.couponBatch.findUniqueOrThrow({ where: { id: productBQueue.currentBatchId! } }),
    ]);
    expect(productABatch.productKey).toBe("PRODUCT_A");
    expect(productBBatch.productKey).toBe("PRODUCT_B");
    expect(productABatch.sequenceNumber).toBe(productAExpectedNextSequence);
    expect(productBBatch.sequenceNumber).toBe(productBExpectedNextSequence);
  });

  it("preserves the zero-cent fee billing-counter behavior", async () => {
    const store = await createStore("zero-fee", 1);
    const billableStore = await createStore("billable-fee", 20);
    await prepareBatch(store.adminId, 100, 1);
    const zeroFee = await issue(store.cashierId, "zero-fee-first", 100);
    expect(zeroFee.coupon.platformFeeCents).toBe(0);
    expect((await authPrisma.store.findUniqueOrThrow({ where: { id: store.store.id } })).outstandingCouponCount).toBe(0);

    const billable = await issue(billableStore.cashierId, "zero-fee-second", 10_000);
    expect(billable.coupon.platformFeeCents).toBe(1);
    expect((await authPrisma.store.findUniqueOrThrow({ where: { id: billableStore.store.id } })).outstandingCouponCount).toBe(1);
  });
});

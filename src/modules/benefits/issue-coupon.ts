import "server-only";
import { randomBytes, randomInt } from "node:crypto";
import { Prisma } from "@/generated/prisma/client";
import { authPrisma } from "@/lib/auth/session";

const MAX_INT = 2_147_483_647;

function makePublicCode() {
  return randomBytes(18).toString("base64url");
}

export function chooseDistinct<T>(items: T[], count: number): T[] {
  if (!Number.isSafeInteger(count) || count < 1 || count > items.length) {
    throw new Error("COUPON_DRAW_WINNER_COUNT_INVALID");
  }
  const pool = [...items];
  for (let index = 0; index < count; index += 1) {
    const selected = index + randomInt(pool.length - index);
    [pool[index], pool[selected]] = [pool[selected]!, pool[index]!];
  }
  return pool.slice(0, count);
}

export function calculateAveragePurchaseCents(amounts: number[]) {
  if (amounts.length < 1 || amounts.some((amount) =>
    !Number.isSafeInteger(amount) || amount <= 0 || amount > MAX_INT
  )) {
    throw new Error("COUPON_BATCH_AVERAGE_INPUT_INVALID");
  }
  const total = amounts.reduce((sum, amount) => sum + BigInt(amount), 0n);
  const average = Number((total + BigInt(Math.floor(amounts.length / 2))) / BigInt(amounts.length));
  if (!Number.isSafeInteger(average) || average < 1 || average > MAX_INT) {
    throw new Error("COUPON_BATCH_AVERAGE_OUT_OF_RANGE");
  }
  return { totalPurchaseAmountCents: total, averagePurchaseAmountCents: average };
}

export const PLATFORM_COMMISSION_BANDS = [
  { key: "1_20", minCents: 100, maxCents: 2000 },
  { key: "20_50", minCents: 2001, maxCents: 5000 },
  { key: "50_100", minCents: 5001, maxCents: 10000 },
  { key: "100_200", minCents: 10001, maxCents: 20000 },
  { key: "200_400", minCents: 20001, maxCents: 40000 },
  { key: "400_600", minCents: 40001, maxCents: 60000 },
  { key: "600_800", minCents: 60001, maxCents: 80000 },
  { key: "800_1000", minCents: 80001, maxCents: 100000 },
  { key: "over_1000", minCents: 100001, maxCents: null },
] as const;

export type PlatformCommissionConfig = { version: 1; ratesBasisPoints: number[] };

export function resolvePlatformCommissionRate(amountCents: number, config: PlatformCommissionConfig) {
  if (!Number.isSafeInteger(amountCents) || amountCents < 100 || config.version !== 1 || !Array.isArray(config.ratesBasisPoints)
    || config.ratesBasisPoints.length !== PLATFORM_COMMISSION_BANDS.length
    || config.ratesBasisPoints.some((rate) => !Number.isSafeInteger(rate) || rate < 1 || rate > 10000)) {
    throw new Error("COUPON_PLATFORM_COMMISSION_NOT_CONFIGURED");
  }
  const index = PLATFORM_COMMISSION_BANDS.findIndex((band) =>
    amountCents >= band.minCents && (band.maxCents === null || amountCents <= band.maxCents)
  );
  if (index < 0) throw new Error("COUPON_PLATFORM_COMMISSION_NOT_CONFIGURED");
  return config.ratesBasisPoints[index]!;
}

export function calculatePlatformFeeCents(amountCents: number, rateBasisPoints: number) {
  const numerator = BigInt(amountCents) * BigInt(rateBasisPoints);
  const fee = (numerator + 5_000n) / 10_000n;
  if (fee > BigInt(MAX_INT)) throw new Error("COUPON_PLATFORM_FEE_OUT_OF_RANGE");
  return Number(fee);
}

/**
 * Issues into the authenticated store queue. All terminals of one store share groups;
 * separate stores never share a draw batch. Legacy global batches remain untouched.
 */
export async function issueCoupon(input: {
  issuedById: string;
  idempotencyKey: string;
  purchaseAmountCents: number;
}) {
  if (!input.issuedById.trim()
    || input.idempotencyKey.length < 16
    || input.idempotencyKey.length > 200
    || !Number.isSafeInteger(input.purchaseAmountCents)
    || input.purchaseAmountCents < 1
    || input.purchaseAmountCents > MAX_INT) {
    throw new Error("COUPON_ISSUE_INPUT_INVALID");
  }

  try {
    return await authPrisma.$transaction(async (tx) => {
      const actor = await tx.user.findUnique({
        where: { id: input.issuedById },
        select: { id: true, role: true, status: true, storeId: true },
      });
      if (!actor || actor.status !== "ACTIVE" || actor.role !== "CASHIER" || !actor.storeId) {
        throw new Error("COUPON_ISSUER_FORBIDDEN");
      }

      // Serialize this store only before reading its mutable rules. Other stores remain independent.
      await tx.$queryRaw`SELECT "id" FROM "Store" WHERE "id" = ${actor.storeId} FOR UPDATE`;
      const store = await tx.store.findUnique({
        where: { id: actor.storeId },
        select: {
          id: true,
          status: true,

          couponLimit: true,
          couponBatchSize: true,
          couponWinnersPerBatch: true,
          couponDrawRuleVersion: true,
        },
      });
      if (!store || store.status !== "ACTIVE") throw new Error("COUPON_STORE_INACTIVE");
      const existing = await tx.coupon.findUnique({ where: { idempotencyKey: input.idempotencyKey } });
      if (existing) {
        if (existing.storeId !== store.id || existing.issuedById !== actor.id) {
          throw new Error("COUPON_IDEMPOTENCY_KEY_CONFLICT");
        }
        const batch = await tx.couponBatch.findUnique({ where: { id: existing.batchId } });
        return { coupon: existing, batch, replayed: true };
      }

      if (input.purchaseAmountCents < 100) throw new Error("COUPON_PURCHASE_BELOW_PLATFORM_MINIMUM");

      const commissionSetting = await tx.setting.findUnique({ where: { key: "coupon.platform.commission.bands.v1" } });
      let commissionConfig: PlatformCommissionConfig | null = null;
      try {
        commissionConfig = commissionSetting ? JSON.parse(commissionSetting.value) as PlatformCommissionConfig : null;
      } catch {
        commissionConfig = null;
      }
      if (!commissionConfig) throw new Error("COUPON_PLATFORM_COMMISSION_NOT_CONFIGURED");
      const commissionRateBasisPoints = resolvePlatformCommissionRate(input.purchaseAmountCents, commissionConfig);
      const platformFeeCents = calculatePlatformFeeCents(input.purchaseAmountCents, commissionRateBasisPoints);
      if (platformFeeCents > 0) {
        // Enforce the cap in the database statement itself. Comparing the two
        // columns avoids relying on a previously-read limit/counter snapshot and
        // makes concurrent terminal reservations atomic under PostgreSQL.
        const reserved = await tx.$queryRaw<Array<{ id: string }>>`
          UPDATE "Store"
          SET "outstandingCouponCount" = "outstandingCouponCount" + 1
          WHERE "id" = ${store.id}
            AND "status" = 'ACTIVE'
            AND "outstandingCouponCount" < "couponLimit"
          RETURNING "id"
        `;
        if (reserved.length !== 1) throw new Error("COUPON_STORE_BILLING_LIMIT_REACHED");
      }

      const raced = await tx.coupon.findUnique({ where: { idempotencyKey: input.idempotencyKey } });
      if (raced) {
        if (raced.storeId !== store.id || raced.issuedById !== actor.id) {
          throw new Error("COUPON_IDEMPOTENCY_KEY_CONFLICT");
        }
        if (platformFeeCents > 0) {
          const released = await tx.store.updateMany({
            where: { id: store.id, outstandingCouponCount: { gte: 1 } },
            data: { outstandingCouponCount: { decrement: 1 } },
          });
          if (released.count !== 1) throw new Error("COUPON_STORE_COUNTER_INVARIANT");
        }
        const batch = await tx.couponBatch.findUnique({ where: { id: raced.batchId } });
        return { coupon: raced, batch, replayed: true };
      }

      let queue = await tx.couponQueueState.findUnique({ where: { id: store.id } });
      if (!queue) {
        // First issuance initializes this store's independent sequence.
        const rule = {
          batchSize: store.couponBatchSize,
          winnersPerBatch: store.couponWinnersPerBatch,
          version: store.couponDrawRuleVersion,
        };
        if (rule.batchSize < 1 || rule.winnersPerBatch < 1 || rule.winnersPerBatch > rule.batchSize) {
          throw new Error("COUPON_STORE_DRAW_CONFIG_INVALID");
        }
        const firstBatch = await tx.couponBatch.create({
          data: {
            storeId: store.id,
            sequenceNumber: 1,
            batchSize: rule.batchSize,
            winnersPerBatch: rule.winnersPerBatch,
            ruleVersion: rule.version,
          },
        });
        queue = await tx.couponQueueState.create({
          data: {
            id: store.id,
            storeId: store.id,
            currentBatchId: firstBatch.id,
            currentBatchSequence: 1,
            currentBatchCount: 0,
            nextBatchSequence: 2,
          },
        });
      }

      if (!queue.currentBatchId) throw new Error("COUPON_QUEUE_STATE_UNAVAILABLE");
      const currentBatch = await tx.couponBatch.findUnique({
        where: { id: queue.currentBatchId },
        select: { id: true, storeId: true, sequenceNumber: true, batchSize: true, winnersPerBatch: true, ruleVersion: true, status: true },
      });
      if (!currentBatch || currentBatch.storeId !== store.id || currentBatch.status !== "OPEN"
        || queue.currentBatchCount >= currentBatch.batchSize) {
        throw new Error("COUPON_QUEUE_STATE_UNAVAILABLE");
      }
      const slotCount = queue.currentBatchCount + 1;
      await tx.couponQueueState.update({
        where: { id: store.id },
        data: { currentBatchCount: slotCount },
      });
      const slot = {
        currentBatchId: currentBatch.id,
        currentBatchSequence: currentBatch.sequenceNumber,
        currentBatchCount: slotCount,
        nextBatchSequence: queue.nextBatchSequence,
        batchSize: currentBatch.batchSize,
        winnersPerBatch: currentBatch.winnersPerBatch,
        ruleVersion: currentBatch.ruleVersion,
      };

      const coupon = await tx.coupon.create({
        data: {
          publicCode: makePublicCode(),
          idempotencyKey: input.idempotencyKey,
          storeId: store.id,
          issuedById: actor.id,
          batchId: slot.currentBatchId,
          purchaseAmountCents: input.purchaseAmountCents,
          minimumPurchaseAmountCents: 0,
          commissionRateBasisPoints,
          platformFeeCents,
        },
      });

      let savedCoupon = coupon;
      let batch: {
        id: string;
        sequenceNumber: number;
        status: "OPEN" | "DRAWN";
        completedAt: Date | null;
        batchSize: number;
        winnersPerBatch: number;
        ruleVersion: number;
        averagePurchaseAmountCents: number | null;
      };

      if (slot.currentBatchCount === slot.batchSize) {
        const members = await tx.coupon.findMany({
          where: { batchId: slot.currentBatchId, storeId: store.id },
          select: { id: true, purchaseAmountCents: true },
        });
        if (members.length !== slot.batchSize) throw new Error("COUPON_BATCH_COMPLETION_INVARIANT");
        const { totalPurchaseAmountCents, averagePurchaseAmountCents } = calculateAveragePurchaseCents(
          members.map((member) => member.purchaseAmountCents),
        );

        const winners = chooseDistinct(members, slot.winnersPerBatch);
        const winnerIds = winners.map((winner) => winner.id);
        const now = new Date();
        const deadline = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
        const markedWinners = await tx.coupon.updateMany({
          where: { id: { in: winnerIds }, batchId: slot.currentBatchId, storeId: store.id, status: "ACTIVE" },
          data: { status: "WINNER", drawnAt: now, customerRedemptionDeadline: deadline },
        });
        if (markedWinners.count !== slot.winnersPerBatch) throw new Error("COUPON_BATCH_WINNER_INVARIANT");
        if (winnerIds.includes(coupon.id)) {
          savedCoupon = await tx.coupon.findUniqueOrThrow({ where: { id: coupon.id } });
        }

        const drawnBatch = await tx.couponBatch.update({
          where: { id: slot.currentBatchId },
          data: {
            status: "DRAWN",
            completedAt: now,
            totalPurchaseAmountCents,
            averagePurchaseAmountCents,
          },
        });

        // The store row remains locked for this transaction, so the next group
        // snapshots the latest individually configured rules atomically.
        const nextRule = {
          batchSize: store.couponBatchSize,
          winnersPerBatch: store.couponWinnersPerBatch,
          version: store.couponDrawRuleVersion,
        };
        if (nextRule.batchSize < 1 || nextRule.winnersPerBatch < 1 || nextRule.winnersPerBatch > nextRule.batchSize) {
          throw new Error("COUPON_STORE_DRAW_CONFIG_INVALID");
        }
        const nextBatch = await tx.couponBatch.create({
          data: {
            storeId: store.id,
            sequenceNumber: slot.nextBatchSequence,
            batchSize: nextRule.batchSize,
            winnersPerBatch: nextRule.winnersPerBatch,
            ruleVersion: nextRule.version,
          },
        });
        await tx.couponQueueState.update({
          where: { id: store.id },
          data: {
            currentBatchId: nextBatch.id,
            currentBatchSequence: nextBatch.sequenceNumber,
            currentBatchCount: 0,
            nextBatchSequence: { increment: 1 },
          },
        });
        batch = {
          id: drawnBatch.id,
          sequenceNumber: drawnBatch.sequenceNumber,
          status: "DRAWN",
          completedAt: drawnBatch.completedAt,
          batchSize: slot.batchSize,
          winnersPerBatch: slot.winnersPerBatch,
          ruleVersion: slot.ruleVersion,
          averagePurchaseAmountCents,
        };
      } else {
        batch = {
          id: slot.currentBatchId,
          sequenceNumber: slot.currentBatchSequence,
          status: "OPEN",
          completedAt: null,
          batchSize: slot.batchSize,
          winnersPerBatch: slot.winnersPerBatch,
          ruleVersion: slot.ruleVersion,
          averagePurchaseAmountCents: null,
        };
      }

      return { coupon: savedCoupon, batch, replayed: false };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted, maxWait: 15_000, timeout: 30_000 });
  } catch (error) {
    const existing = await authPrisma.coupon.findUnique({
      where: { idempotencyKey: input.idempotencyKey },
    });
    if (existing) {
      if (existing.issuedById !== input.issuedById) {
        throw new Error("COUPON_IDEMPOTENCY_KEY_CONFLICT");
      }
      const batch = await authPrisma.couponBatch.findUnique({ where: { id: existing.batchId } });
      return { coupon: existing, batch, replayed: true };
    }
    throw error;
  }
}

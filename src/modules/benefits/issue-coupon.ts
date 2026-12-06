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

export function calculatePrizeAllocationCents(totalCommissionCents: bigint, winnersCount: number) {
  if (typeof totalCommissionCents !== "bigint" || totalCommissionCents < 0n
    || !Number.isSafeInteger(winnersCount) || winnersCount < 1) {
    throw new Error("COUPON_PRIZE_ALLOCATION_INPUT_INVALID");
  }
  const prizePoolCents = totalCommissionCents;
  const platformShareCents = 0n;
  const prizePerWinner = prizePoolCents / BigInt(winnersCount + 1);
  if (prizePerWinner < 1n || prizePerWinner > BigInt(MAX_INT)) {
    throw new Error("COUPON_BATCH_PRIZE_POOL_INSUFFICIENT");
  }
  // The bank is a guaranteed reserve, not a coupon or a draw participant.
  // It receives the same base share as each winner plus all division remainder.
  const bankReservedCents = prizePoolCents - prizePerWinner * BigInt(winnersCount);
  return { totalCommissionCents, prizePoolCents, platformShareCents, bankReservedCents, prizePerWinnerCents: Number(prizePerWinner) };
}

export function resolveStoreCommissionRate(amountCents: number, rateBasisPoints: number) {
  if (!Number.isSafeInteger(amountCents) || amountCents < 100
    || !Number.isSafeInteger(rateBasisPoints) || rateBasisPoints < 1 || rateBasisPoints > 10000) {
    throw new Error("COUPON_STORE_COMMISSION_NOT_CONFIGURED");
  }
  return rateBasisPoints;
}

export function calculatePlatformFeeCents(amountCents: number, rateBasisPoints: number) {
  const numerator = BigInt(amountCents) * BigInt(rateBasisPoints);
  const fee = (numerator + 5_000n) / 10_000n;
  if (fee > BigInt(MAX_INT)) throw new Error("COUPON_PLATFORM_FEE_OUT_OF_RANGE");
  return Number(fee);
}

/**
 * Issues into the store's configured draw queue. Individual queues are isolated;
 * shared stores use the historical global queue. Each coupon snapshots its store commission.
 */

const GLOBAL_QUEUE_STATE_ID = "global";
const GLOBAL_DRAW_CONFIG_ID = "global";

async function issueSharedCoupon(
  tx: Prisma.TransactionClient,
  input: { idempotencyKey: string; purchaseAmountCents: number },
  actor: { id: string },
  store: { id: string },
  commissionRateBasisPoints: number,
  platformFeeCents: number,
) {
  const configs = await tx.$queryRaw<Array<{ batchSize: number; winnersPerBatch: number; version: number }>>`
    SELECT "batchSize", "winnersPerBatch", "version"
    FROM "CouponDrawConfig"
    WHERE "id" = ${GLOBAL_DRAW_CONFIG_ID}
    FOR SHARE
  `;
  const config = configs[0];
  if (!config) throw new Error("COUPON_SHARED_DRAW_CONFIG_UNAVAILABLE");

  await tx.$executeRaw`
    INSERT INTO "CouponQueueState"
      ("id", "storeId", "currentBatchId", "currentBatchSequence", "currentBatchCount", "nextBatchSequence", "updatedAt")
    VALUES (${GLOBAL_QUEUE_STATE_ID}, NULL, NULL, 1, 0, 1, NOW())
    ON CONFLICT ("id") DO NOTHING
  `;
  const queues = await tx.$queryRaw<Array<{
    currentBatchId: string | null;
    currentBatchSequence: number;
    currentBatchCount: number;
    nextBatchSequence: number;
  }>>`
    SELECT "currentBatchId", "currentBatchSequence", "currentBatchCount", "nextBatchSequence"
    FROM "CouponQueueState"
    WHERE "id" = ${GLOBAL_QUEUE_STATE_ID}
    FOR UPDATE
  `;
  const queue = queues[0];
  if (!queue) throw new Error("COUPON_QUEUE_STATE_UNAVAILABLE");

  let currentBatchId = queue.currentBatchId;
  const currentBatchSequence = queue.currentBatchSequence;
  let currentBatchCount = queue.currentBatchCount;
  let nextBatchSequence = queue.nextBatchSequence;
  if (!currentBatchId) {
    const firstBatch = await tx.couponBatch.create({
      data: {
        storeId: null,
        sequenceNumber: currentBatchSequence,
        batchSize: config.batchSize,
        winnersPerBatch: config.winnersPerBatch,
        ruleVersion: config.version,
      },
    });
    currentBatchId = firstBatch.id;
    currentBatchCount = 0;
    nextBatchSequence = currentBatchSequence + 1;
    await tx.couponQueueState.update({
      where: { id: GLOBAL_QUEUE_STATE_ID },
      data: {
        currentBatchId,
        currentBatchSequence,
        currentBatchCount: 0,
        nextBatchSequence,
      },
    });
  }

  const currentBatch = await tx.couponBatch.findUnique({
    where: { id: currentBatchId },
    select: { id: true, storeId: true, sequenceNumber: true, batchSize: true, winnersPerBatch: true, ruleVersion: true, status: true },
  });
  if (!currentBatch || currentBatch.storeId !== null || currentBatch.status !== "OPEN"
    || currentBatchCount >= currentBatch.batchSize) {
    throw new Error("COUPON_QUEUE_STATE_UNAVAILABLE");
  }

  // The database membership count is authoritative; never issue from a stale queue counter.
  const actualMemberCount = await tx.coupon.count({ where: { batchId: currentBatch.id } });
  if (actualMemberCount !== currentBatchCount) {
    throw new Error(`COUPON_QUEUE_COUNTER_DIVERGENCE:${currentBatch.id}:${currentBatchCount}:${actualMemberCount}`);
  }

  const slotCount = actualMemberCount + 1;
  await tx.couponQueueState.update({
    where: { id: GLOBAL_QUEUE_STATE_ID },
    data: { currentBatchCount: slotCount },
  });
  const coupon = await tx.coupon.create({
    data: {
      publicCode: makePublicCode(),
      idempotencyKey: input.idempotencyKey,
      storeId: store.id,
      issuedById: actor.id,
      batchId: currentBatch.id,
      purchaseAmountCents: input.purchaseAmountCents,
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
    prizePerWinnerCents: number | null;
  };

  if (slotCount === currentBatch.batchSize) {
    const members = await tx.coupon.findMany({
      where: { batchId: currentBatch.id },
      select: { id: true, platformFeeCents: true },
    });
    if (members.length !== currentBatch.batchSize) throw new Error("COUPON_BATCH_COMPLETION_INVARIANT");
    const allocation = calculatePrizeAllocationCents(
      members.reduce((sum, member) => sum + BigInt(member.platformFeeCents), 0n),
      currentBatch.winnersPerBatch,
    );
    const winners = chooseDistinct(members, currentBatch.winnersPerBatch);
    const winnerIds = winners.map((winner) => winner.id);
    const now = new Date();
    const deadline = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
    const marked = await tx.coupon.updateMany({
      where: { id: { in: winnerIds }, batchId: currentBatch.id, status: "ACTIVE" },
      data: { status: "WINNER", drawnAt: now, customerRedemptionDeadline: deadline },
    });
    if (marked.count !== currentBatch.winnersPerBatch) throw new Error("COUPON_BATCH_WINNER_INVARIANT");
    if (winnerIds.includes(coupon.id)) savedCoupon = await tx.coupon.findUniqueOrThrow({ where: { id: coupon.id } });

    const drawnBatch = await tx.couponBatch.update({
      where: { id: currentBatch.id },
      data: {
        status: "DRAWN", completedAt: now,
        totalCommissionCents: allocation.totalCommissionCents,
        prizePoolCents: allocation.prizePoolCents,
        platformShareCents: allocation.platformShareCents,
        bankReservedCents: allocation.bankReservedCents,
        prizePerWinnerCents: allocation.prizePerWinnerCents,
        prizeRuleVersion: 2,
      },
    });
    const latestConfigs = await tx.$queryRaw<Array<{ batchSize: number; winnersPerBatch: number; version: number }>>`
      SELECT "batchSize", "winnersPerBatch", "version"
      FROM "CouponDrawConfig"
      WHERE "id" = ${GLOBAL_DRAW_CONFIG_ID}
      FOR SHARE
    `;
    const nextRule = latestConfigs[0];
    if (!nextRule) throw new Error("COUPON_SHARED_DRAW_CONFIG_UNAVAILABLE");
    const nextBatch = await tx.couponBatch.create({
      data: {
        storeId: null,
        sequenceNumber: nextBatchSequence,
        batchSize: nextRule.batchSize,
        winnersPerBatch: nextRule.winnersPerBatch,
        ruleVersion: nextRule.version,
      },
    });
    await tx.couponQueueState.update({
      where: { id: GLOBAL_QUEUE_STATE_ID },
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
      batchSize: currentBatch.batchSize,
      winnersPerBatch: currentBatch.winnersPerBatch,
      ruleVersion: currentBatch.ruleVersion,
      prizePerWinnerCents: allocation.prizePerWinnerCents,
    };
  } else {
    batch = {
      id: currentBatch.id,
      sequenceNumber: currentBatch.sequenceNumber,
      status: "OPEN",
      completedAt: null,
      batchSize: currentBatch.batchSize,
      winnersPerBatch: currentBatch.winnersPerBatch,
      ruleVersion: currentBatch.ruleVersion,
      prizePerWinnerCents: null,
    };
  }

  return { coupon: savedCoupon, batch, replayed: false };
}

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
          couponDrawMode: true,
          commissionRateBasisPoints: true,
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

      if (input.purchaseAmountCents < 100) throw new Error("COUPON_PURCHASE_BELOW_MINIMUM");

      const commissionRateBasisPoints = resolveStoreCommissionRate(
        input.purchaseAmountCents,
        store.commissionRateBasisPoints,
      );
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

      // All stores join one continuous global draw queue; store-level modes are legacy metadata.
      return await issueSharedCoupon(tx, input, actor, store, commissionRateBasisPoints, platformFeeCents);

      /* Legacy per-store issuance path retained temporarily for reference, but unreachable.
      let queue = await tx.couponQueueState.findUnique({ where: { id: store.id } });
      if (!queue) {
        // First issuance initializes this store's independent sequence.
        const rule = {
          batchSize: store.couponBatchSize,
          winnersPerBatch: store.couponWinnersPerBatch,
          version: store.couponDrawRuleVersion,
        };
        if (!rule.batchSize || !rule.winnersPerBatch || rule.batchSize < 1 || rule.winnersPerBatch < 1 || rule.winnersPerBatch > rule.batchSize) {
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
        prizePerWinnerCents: number | null;
      };

      if (slot.currentBatchCount === slot.batchSize) {
        const members = await tx.coupon.findMany({
          where: { batchId: slot.currentBatchId, storeId: store.id },
          select: { id: true, platformFeeCents: true },
        });
        if (members.length !== slot.batchSize) throw new Error("COUPON_BATCH_COMPLETION_INVARIANT");
        const allocation = calculatePrizeAllocationCents(
          members.reduce((sum, member) => sum + BigInt(member.platformFeeCents), 0n),
          slot.winnersPerBatch,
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
            totalCommissionCents: allocation.totalCommissionCents,
            prizePoolCents: allocation.prizePoolCents,
            platformShareCents: allocation.platformShareCents,
            bankReservedCents: allocation.bankReservedCents,
            prizePerWinnerCents: allocation.prizePerWinnerCents,
            prizeRuleVersion: 2,
          },
        });

        // The store row remains locked for this transaction, so the next group
        // snapshots the latest individually configured rules atomically.
        const nextRule = {
          batchSize: store.couponBatchSize,
          winnersPerBatch: store.couponWinnersPerBatch,
          version: store.couponDrawRuleVersion,
        };
        if (!nextRule.batchSize || !nextRule.winnersPerBatch || nextRule.batchSize < 1 || nextRule.winnersPerBatch < 1 || nextRule.winnersPerBatch > nextRule.batchSize) {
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
          prizePerWinnerCents: allocation.prizePerWinnerCents,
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
          prizePerWinnerCents: null,
        };
      }

      return { coupon: savedCoupon, batch, replayed: false };
      */
    }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted, maxWait: 15_000, timeout: 30_000 });
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("COUPON_QUEUE_COUNTER_DIVERGENCE:")) {
      const [, batchId, expected, actual] = error.message.split(":");
      await authPrisma.auditEvent.create({ data: {
        action: "COUPON_QUEUE_COUNTER_DIVERGENCE", entityType: "CouponBatch", entityId: batchId,
        metadata: { queueCounter: Number(expected), databaseMemberCount: Number(actual), source: "coupon-issuance" },
      } });
      throw new Error("COUPON_QUEUE_COUNTER_DIVERGENCE");
    }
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

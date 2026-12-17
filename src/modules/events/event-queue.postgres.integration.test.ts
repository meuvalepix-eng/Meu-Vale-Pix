import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { authPrisma } from "@/lib/auth/session";
import { closeEventQueueGroupManually, issueFreeEventCoupon, issuePaidEventCoupon } from "./event-queue";

const enabled = process.env.RUN_POSTGRES_INTEGRATION === "1";
const suite = enabled ? describe : describe.skip;

suite("PostgreSQL independent event queues", () => {
  const databaseUrl = process.env.DATABASE_URL ?? "";
  if (enabled) {
    if (!databaseUrl) throw new Error("DATABASE_URL is required for event queue integration tests");
    const parsed = new URL(databaseUrl);
    if (!["localhost", "127.0.0.1", "::1", "postgres"].includes(parsed.hostname)
      || parsed.pathname.replace(/^\//, "").split("?")[0] !== "meuvalepix_test") {
      throw new Error("Refusing to run event queue tests outside local meuvalepix_test");
    }
  }

  const suffix = randomUUID();
  const adminId = `it-event-admin-${suffix}`;
  const operatorId = `it-event-operator-${suffix}`;
  const secondOperatorId = `it-event-operator-2-${suffix}`;
  let eventId = "";
  const prizeIds: string[] = [];
  const queueIds: string[] = [];

  async function createPrize(label: string, targetGroupSize: number) {
    const prize = await authPrisma.eventPrize.create({
      data: {
        eventId,
        name: label,
        prizeType: "MONETARY",
        declaredValueCents: 10000,
        participationMode: "FREE_ONLY",
        paidPriceCents: null,
        targetGroupSize,
        winnersPerGroup: 1,
      },
    });
    prizeIds.push(prize.id);
    const queue = await authPrisma.eventQueue.create({
      data: {
        eventId,
        prizeId: prize.id,
        status: "ACTIVE",
        participationMode: "FREE_ONLY",
        paidPriceCents: null,
        targetGroupSize,
        winnersPerGroup: 1,
      },
    });
    queueIds.push(queue.id);
    return { prize, queue };
  }

  async function issue(prizeId: string, key: string) {
    return issueFreeEventCoupon({
      eventId,
      prizeId,
      issuedByUserId: operatorId,
      idempotencyKey: `it-event-${suffix}-${key}`,
    });
  }

  beforeAll(async () => {
    await authPrisma.$connect();
    await authPrisma.user.create({
      data: { id: adminId, username: adminId, passwordHash: "integration-test", role: "ADMIN" },
    });
    await authPrisma.user.create({
      data: { id: operatorId, username: operatorId, passwordHash: "integration-test", role: "CASHIER" },
    });
    await authPrisma.user.create({
      data: { id: secondOperatorId, username: secondOperatorId, passwordHash: "integration-test", role: "CASHIER" },
    });
    const event = await authPrisma.event.create({
      data: { name: `Event queue integration ${suffix}`, createdById: adminId, status: "ACTIVE" },
    });
    eventId = event.id;
    await authPrisma.eventOperator.createMany({ data: [{ eventId, userId: operatorId }, { eventId, userId: secondOperatorId }] });
  });

  afterAll(async () => {
    if (eventId) {
      await authPrisma.eventCoupon.deleteMany({ where: { eventId } });
      const groups = await authPrisma.eventGroup.findMany({ where: { queueId: { in: queueIds } }, select: { id: true } });
      if (groups.length) await authPrisma.eventDrawResult.deleteMany({ where: { groupId: { in: groups.map((group) => group.id) } } });
      await authPrisma.eventGroup.deleteMany({ where: { queueId: { in: queueIds } } });
      await authPrisma.eventQueue.deleteMany({ where: { id: { in: queueIds } } });
      await authPrisma.eventPrize.deleteMany({ where: { id: { in: prizeIds } } });
      await authPrisma.eventOperator.deleteMany({ where: { eventId } });
      await authPrisma.event.deleteMany({ where: { id: eventId } });
    }
    // Remove only test-owned audit records before deleting disposable actor users.
    await authPrisma.auditEvent.deleteMany({ where: { actorId: { in: [adminId, operatorId, secondOperatorId] } } });
    await authPrisma.user.deleteMany({ where: { id: { in: [adminId, operatorId, secondOperatorId] } } });
    await authPrisma.$disconnect();
  });

  it("draws automatically at the exact eligible target and opens the next group atomically", async () => {
    const { prize, queue } = await createPrize("Automatic draw", 2);
    const first = await issue(prize.id, "automatic-1");
    expect(first.group.sequence).toBe(1);
    expect(first.group.status).toBe("OPEN");
    expect(first.draw).toBeNull();

    const second = await issue(prize.id, "automatic-2");
    expect(second.draw?.eligibleCount).toBe(2);
    expect(second.draw?.winners).toHaveLength(1);
    expect(second.group.status).toBe("DRAWN");

    const drawn = await authPrisma.eventGroup.findUniqueOrThrow({ where: { id: second.group.id } });
    const next = await authPrisma.eventGroup.findFirstOrThrow({ where: { queueId: queue.id, status: "OPEN" } });
    const result = await authPrisma.eventDrawResult.findUniqueOrThrow({ where: { groupId: drawn.id } });
    expect(drawn.status).toBe("DRAWN");
    expect(result.trigger).toBe("AUTOMATIC");
    expect(next.sequence).toBe(2);
    expect(await authPrisma.eventCoupon.count({ where: { groupId: drawn.id, status: "WINNER" } })).toBe(1);
  });

  it("replays the same idempotency key without duplicating a coupon", async () => {
    const { prize } = await createPrize("Idempotency", 5);
    const first = await issue(prize.id, "idempotent");
    const replay = await issue(prize.id, "idempotent");
    expect(first.coupon.id).toBe(replay.coupon.id);
    expect(replay.replayed).toBe(true);
    expect(await authPrisma.eventCoupon.count({ where: { prizeId: prize.id } })).toBe(1);
  });

  it("manually draws all real eligible coupons below the target", async () => {
    const { prize, queue } = await createPrize("Manual draw", 5);
    await issue(prize.id, "manual-1");
    await issue(prize.id, "manual-2");
    const outcome = await closeEventQueueGroupManually({ eventId, prizeId: prize.id, actorId: adminId });
    expect(outcome.eligibleCount).toBe(2);
    expect(outcome.winners).toHaveLength(1);
    const result = await authPrisma.eventDrawResult.findUniqueOrThrow({ where: { groupId: outcome.result.groupId } });
    expect(result.trigger).toBe("MANUAL");
    expect(await authPrisma.eventCoupon.count({ where: { queueId: queue.id, status: "WINNER" } })).toBe(1);
    expect(await authPrisma.eventGroup.count({ where: { queueId: queue.id, status: "OPEN" } })).toBe(1);
  });

  it("attributes coupons to the individual terminal user in a multi-user event", async () => {
    const { prize } = await createPrize("Per-terminal attribution", 5);
    const result = await issueFreeEventCoupon({
      eventId,
      prizeId: prize.id,
      issuedByUserId: secondOperatorId,
      idempotencyKey: "it-event-" + suffix + "-second-terminal",
    });
    expect(result.coupon.issuedByUserId).toBe(secondOperatorId);
    expect(await authPrisma.eventOperator.count({ where: { eventId, active: true } })).toBe(2);
  });

  it("refuses Pix-paid coupon issuance in a free event", async () => {
    const { prize } = await createPrize("No payments in free event", 5);
    await expect(issuePaidEventCoupon({
      eventId,
      prizeId: prize.id,
      issuedByUserId: operatorId,
      idempotencyKey: "it-event-" + suffix + "-forbidden-paid",
      paymentReference: "asaas-" + suffix,
      paidPriceCents: 500,
    })).rejects.toThrow("EVENT_FREE_MODE_NO_PAYMENT");
    expect(await authPrisma.eventCoupon.count({ where: { prizeId: prize.id } })).toBe(0);
  });

  it("processes different prize queues independently", async () => {
    const first = await createPrize("Independent one", 3);
    const second = await createPrize("Independent two", 3);
    const [a, b] = await Promise.all([
      issue(first.prize.id, "independent-1"),
      issue(second.prize.id, "independent-2"),
    ]);
    expect(a.group.sequence).toBe(1);
    expect(b.group.sequence).toBe(1);
    expect(a.group.queueId).not.toBe(b.group.queueId);
  });
});

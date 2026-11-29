import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { authPrisma, getSessionUser, SESSION_COOKIE } from "@/lib/auth/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const CONFIG_ID = "global";
const headers = { "Cache-Control": "no-store, private" };
const schema = z.object({
  batchSize: z.number().int().min(1).max(100_000),
  winnersPerBatch: z.number().int().min(1).max(100_000),
}).strict();

async function admin(request: NextRequest) {
  const user = await getSessionUser(request.cookies.get(SESSION_COOKIE)?.value);
  if (!user) return { error: NextResponse.json({ error: "É necessário entrar na conta." }, { status: 401, headers }) };
  if (user.role !== "ADMIN" || user.mustChangePassword) {
    return { error: NextResponse.json({ error: "Acesso não permitido." }, { status: 403, headers }) };
  }
  return { user };
}

function validOrigin(request: NextRequest) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host")?.trim().toLowerCase();
  if (!origin || !host) return false;
  try {
    const parsed = new URL(origin);
    return (parsed.protocol === "https:" || parsed.protocol === "http:") && parsed.host.toLowerCase() === host;
  } catch { return false; }
}

export async function GET(request: NextRequest) {
  const access = await admin(request);
  if ("error" in access) return access.error;
  try {
    const [config, legacyQueue, queues] = await Promise.all([
      authPrisma.couponDrawConfig.findUnique({ where: { id: CONFIG_ID } }),
      authPrisma.couponQueueState.findUnique({ where: { id: "global" } }),
      authPrisma.couponQueueState.findMany({
        where: { storeId: { not: null } },
        orderBy: { updatedAt: "desc" },
      }),
    ]);
    if (!config) throw new Error("Coupon draw config unavailable");
    const activeBatch = legacyQueue?.currentBatchId
      ? await authPrisma.couponBatch.findUnique({ where: { id: legacyQueue.currentBatchId } })
      : null;
    const storeIds = queues.flatMap((queue) => queue.storeId ? [queue.storeId] : []);
    const [stores, batches] = await Promise.all([
      authPrisma.store.findMany({ where: { id: { in: storeIds } }, select: { id: true, name: true } }),
      authPrisma.couponBatch.findMany({
        where: { id: { in: queues.flatMap((queue) => queue.currentBatchId ? [queue.currentBatchId] : []) } },
        select: { id: true, storeId: true, sequenceNumber: true, batchSize: true, winnersPerBatch: true, ruleVersion: true },
      }),
    ]);
    const storeNames = new Map(stores.map((store) => [store.id, store.name]));
    const batchesById = new Map(batches.map((batch) => [batch.id, batch]));
    const storeBatches = queues.flatMap((queue) => {
      if (!queue.storeId || !queue.currentBatchId) return [];
      const batch = batchesById.get(queue.currentBatchId);
      if (!batch || batch.storeId !== queue.storeId) return [];
      return [{
        storeId: queue.storeId,
        storeName: storeNames.get(queue.storeId) ?? "Loja",
        sequenceNumber: batch.sequenceNumber,
        batchSize: batch.batchSize,
        winnersPerBatch: batch.winnersPerBatch,
        ruleVersion: batch.ruleVersion,
        issuedCoupons: queue.currentBatchCount,
      }];
    });
    return NextResponse.json({
      config: { batchSize: config.batchSize, winnersPerBatch: config.winnersPerBatch, version: config.version, updatedAt: config.updatedAt.toISOString() },
      // Kept for clients that still read the legacy global queue during migration.
      activeBatch: activeBatch && legacyQueue ? {
        sequenceNumber: activeBatch.sequenceNumber,
        batchSize: activeBatch.batchSize,
        winnersPerBatch: activeBatch.winnersPerBatch,
        ruleVersion: activeBatch.ruleVersion,
        issuedCoupons: legacyQueue.currentBatchCount,
      } : null,
      storeBatches,
    }, { headers });
  } catch {
    return NextResponse.json({ error: "Não foi possível carregar as regras dos cupons." }, { status: 500, headers });
  }
}

export async function PUT(request: NextRequest) {
  const access = await admin(request);
  if ("error" in access) return access.error;
  if (!validOrigin(request)) return NextResponse.json({ error: "Requisição inválida." }, { status: 403, headers });

  let body: unknown;
  try { body = await request.json(); }
  catch { return NextResponse.json({ error: "Dados inválidos." }, { status: 400, headers }); }
  const parsed = schema.safeParse(body);
  if (!parsed.success || parsed.data.winnersPerBatch > parsed.data.batchSize) {
    return NextResponse.json({ error: "Informe lotes entre 1 e 100.000 cupons e ganhadores entre 1 e o tamanho do lote." }, { status: 400, headers });
  }

  try {
    const previous = await authPrisma.couponDrawConfig.findUnique({ where: { id: CONFIG_ID } });
    if (!previous) throw new Error("COUPON_DRAW_CONFIG_UNAVAILABLE");
    if (previous.batchSize !== parsed.data.batchSize || previous.winnersPerBatch !== parsed.data.winnersPerBatch) {
      return NextResponse.json({
        error: "Esta combinação ainda não possui aprovação econômica versionada. A regra de produção permanece inalterada.",
      }, { status: 409, headers });
    }
    return NextResponse.json({
      message: "A configuração enviada já é a configuração ativa. Nenhuma alteração foi realizada.",
      config: { batchSize: previous.batchSize, winnersPerBatch: previous.winnersPerBatch, version: previous.version },
    }, { headers });
  } catch {
    return NextResponse.json({ error: "Não foi possível validar a configuração dos cupons." }, { status: 500, headers });
  }
}

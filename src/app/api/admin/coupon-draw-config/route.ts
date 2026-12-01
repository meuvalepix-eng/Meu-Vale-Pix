import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { authPrisma, getSessionUser, SESSION_COOKIE } from "@/lib/auth/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store, private" };
const CONFIG_ID = "global";
const schema = z.object({
  batchSize: z.number().int().min(1).max(100000),
  winnersPerBatch: z.number().int().min(1).max(100000),
}).strict().refine((value) => value.winnersPerBatch <= value.batchSize, "A quantidade de ganhadores não pode superar o tamanho do lote.");

async function requireAdmin(request: NextRequest) {
  const user = await getSessionUser(request.cookies.get(SESSION_COOKIE)?.value);
  if (!user) return { response: NextResponse.json({ error: "É necessário entrar na conta." }, { status: 401, headers }) };
  if (user.role !== "ADMIN" || user.mustChangePassword) return { response: NextResponse.json({ error: "Acesso não permitido." }, { status: 403, headers }) };
  return { user };
}

function validOrigin(request: NextRequest) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  if (!origin || !host) return false;
  try {
    const parsed = new URL(origin);
    return ["http:", "https:"].includes(parsed.protocol) && parsed.host.toLowerCase() === host.toLowerCase();
  } catch { return false; }
}

export async function GET(request: NextRequest) {
  const auth = await requireAdmin(request);
  if (auth.response) return auth.response;
  const config = await authPrisma.couponDrawConfig.findUnique({ where: { id: CONFIG_ID } });
  return NextResponse.json({ config }, { headers });
}

export async function PUT(request: NextRequest) {
  if (!validOrigin(request)) return NextResponse.json({ error: "Requisição inválida." }, { status: 403, headers });
  const auth = await requireAdmin(request);
  if (auth.response) return auth.response;
  let body: unknown;
  try { body = await request.json(); }
  catch { return NextResponse.json({ error: "Dados inválidos." }, { status: 400, headers }); }
  const parsed = schema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Informe tamanho de lote e quantidade de ganhadores válidos." }, { status: 400, headers });

  try {
    const config = await authPrisma.$transaction(async (tx) => {
      const previous = await tx.couponDrawConfig.findUnique({ where: { id: CONFIG_ID } });
      const updated = await tx.couponDrawConfig.upsert({
        where: { id: CONFIG_ID },
        create: { id: CONFIG_ID, batchSize: parsed.data.batchSize, winnersPerBatch: parsed.data.winnersPerBatch, version: 1, updatedById: auth.user.id },
        update: {
          batchSize: parsed.data.batchSize,
          winnersPerBatch: parsed.data.winnersPerBatch,
          version: { increment: 1 },
          updatedById: auth.user.id,
        },
      });
      await tx.auditEvent.create({
        data: {
          actorId: auth.user.id,
          action: "SHARED_COUPON_DRAW_CONFIG_UPDATED",
          entityType: "CouponDrawConfig",
          entityId: CONFIG_ID,
          metadata: {
            batchSizeBefore: previous?.batchSize ?? null,
            batchSizeAfter: updated.batchSize,
            winnersPerBatchBefore: previous?.winnersPerBatch ?? null,
            winnersPerBatchAfter: updated.winnersPerBatch,
            version: updated.version,
          },
        },
      });
      return updated;
    }, { isolationLevel: "Serializable" });
    return NextResponse.json({ config }, { headers });
  } catch {
    return NextResponse.json({ error: "Não foi possível salvar a configuração dos lotes compartilhados." }, { status: 500, headers });
  }
}

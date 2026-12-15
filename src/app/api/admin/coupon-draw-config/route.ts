import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { authPrisma, getSessionUser, SESSION_COOKIE } from "@/lib/auth/session";
import { reconcileCouponProductQueueCounter, updateCouponProductDrawConfig } from "@/modules/benefits/issue-coupon";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store, private" };
const schema = z.object({
  productKey: z.enum(["PRODUCT_A", "PRODUCT_B"]),
  priceCents: z.number().int().min(100).max(2_147_483_647),
  active: z.boolean(),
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
  const configs = await authPrisma.couponDrawConfig.findMany({ orderBy: { productKey: "asc" } });
  return NextResponse.json({ configs }, { headers });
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
    const config = await updateCouponProductDrawConfig({
      productKey: parsed.data.productKey,
      priceCents: parsed.data.priceCents,
      active: parsed.data.active,
      batchSize: parsed.data.batchSize,
      winnersPerBatch: parsed.data.winnersPerBatch,
      actorId: auth.user.id,
    });
    return NextResponse.json({ config }, { headers });
  } catch (error) {
    if (error instanceof Error && error.message === "COUPON_QUEUE_COUNTER_DIVERGENCE") {
      return NextResponse.json({
        error: "A fila da modalidade foi bloqueada por divergência entre o contador e os cupons registrados. É necessária uma reconciliação segura.",
        code: "COUPON_QUEUE_COUNTER_DIVERGENCE",
      }, { status: 409, headers });
    }
    if (error instanceof Error && error.message === "COUPON_PRODUCT_PRICE_INVALID") return NextResponse.json({ error: "O preço do cupom é inválido." }, { status: 400, headers });
    if (error instanceof Error && error.message === "COUPON_SHARED_DRAW_CONFIG_INVALID") {
      return NextResponse.json({ error: "A configuração informada é inválida." }, { status: 400, headers });
    }
    return NextResponse.json({ error: "Não foi possível salvar a configuração dos lotes compartilhados." }, { status: 500, headers });
  }
}

export async function POST(request: NextRequest) {
  if (!validOrigin(request)) return NextResponse.json({ error: "Requisição inválida." }, { status: 403, headers });
  const auth = await requireAdmin(request);
  if (auth.response) return auth.response;
  let body: unknown;
  try { body = await request.json(); }
  catch { return NextResponse.json({ error: "Dados inválidos." }, { status: 400, headers }); }
  const actionSchema = z.object({ action: z.literal("reconcile-counter"), productKey: z.enum(["PRODUCT_A", "PRODUCT_B"]).default("PRODUCT_A") }).strict();
  const parsed = actionSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Ação de reconciliação inválida." }, { status: 400, headers });
  try {
    const result = await reconcileCouponProductQueueCounter(auth.user.id, parsed.data.productKey);
    return NextResponse.json({ result }, { headers });
  } catch (error) {
    if (error instanceof Error && error.message === "COUPON_QUEUE_RECONCILIATION_REQUIRES_DRAW") {
      return NextResponse.json({
        error: "O lote já atingiu a capacidade. A reconciliação não pode substituir o sorteio.",
        code: error.message,
      }, { status: 409, headers });
    }
    if (error instanceof Error && error.message === "COUPON_QUEUE_STATE_UNAVAILABLE") {
      return NextResponse.json({ error: "A fila da modalidade não está em estado válido para reconciliação." }, { status: 409, headers });
    }
    return NextResponse.json({ error: "Não foi possível reconciliar a fila global." }, { status: 500, headers });
  }
}

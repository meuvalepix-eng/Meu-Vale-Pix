import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser, SESSION_COOKIE } from "@/lib/auth/session";
import { authPrisma } from "@/lib/auth/session";
import { startCouponPixPayout } from "@/modules/benefits/start-coupon-pix-payout";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store, private" };
type RouteContext = { params: Promise<{ publicCode: string }> };

const schema = z.union([
  z.object({ method: z.literal("GOODS") }).strict(),
  z.object({
    method: z.literal("PIX"),
    customerPix: z.object({
      pixKey: z.string().trim().min(3).max(200),
      pixKeyType: z.enum(["CPF", "CNPJ", "EMAIL", "PHONE", "EVP"]),
    }).strict(),
  }).strict(),
]);

function validOrigin(request: NextRequest) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  if (!origin || !host) return false;
  try {
    const parsed = new URL(origin);
    return ["http:", "https:"].includes(parsed.protocol) && parsed.host.toLowerCase() === host.toLowerCase();
  } catch { return false; }
}

export async function POST(request: NextRequest, context: RouteContext) {
  if (!validOrigin(request)) {
    return NextResponse.json({ error: "Requisição inválida." }, { status: 403, headers });
  }
  const user = await getSessionUser(request.cookies.get(SESSION_COOKIE)?.value);
  if (!user) return NextResponse.json({ error: "É necessário entrar na conta." }, { status: 401, headers });
  if (user.role !== "CASHIER" || user.status !== "ACTIVE" || user.mustChangePassword || !user.storeId) {
    return NextResponse.json({ error: "Somente uma maquininha ativa da loja emissora pode realizar o resgate escolhido pelo consumidor." }, { status: 403, headers });
  }

  const { publicCode } = await context.params;
  if (!/^[A-Za-z0-9_-]{24}$/.test(publicCode)) {
    return NextResponse.json({ error: "Cupom não encontrado nesta loja." }, { status: 404, headers });
  }

  let raw: unknown;
  try { raw = await request.json(); }
  catch { return NextResponse.json({ error: "Dados inválidos." }, { status: 400, headers }); }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json({ error: "Selecione uma das modalidades e informe os dados Pix exigidos." }, { status: 400, headers });
  }

  try {
    const store = await authPrisma.store.findUnique({ where: { id: user.storeId }, select: { status: true } });
    if (!store || store.status !== "ACTIVE") {
      return NextResponse.json({ error: "A loja emissora está inativa e não pode realizar resgates." }, { status: 403, headers });
    }

    const coupon = await authPrisma.coupon.findFirst({
      where: { publicCode, storeId: user.storeId },
      select: { id: true },
    });
    if (!coupon) return NextResponse.json({ error: "Cupom não encontrado nesta loja." }, { status: 404, headers });

    const payout = await startCouponPixPayout({
      couponId: coupon.id,
      storeId: user.storeId,
      actorId: user.id,
      kind: "CUSTOMER_REDEMPTION",
      method: parsed.data.method,
      ...(parsed.data.method === "PIX" ? { customerPix: parsed.data.customerPix } : {}),
    });

    return NextResponse.json({
      payout: {
        id: payout.id,
        method: payout.method,
        status: payout.status,
        amountCents: payout.amountCents,
        destinationMasked: payout.pixKeyMasked,
        providerStatus: payout.providerStatus,
        requestedAt: payout.requestedAt?.toISOString() ?? null,
      },
      message: "Solicitação registrada. O prêmio só será baixado após a confirmação da transferência pelo provedor Pix.",
    }, { status: 202, headers });
  } catch (error) {
    const code = error instanceof Error ? error.message : "";
    if (code === "COUPON_PAYOUT_ACTOR_FORBIDDEN") return NextResponse.json({ error: "Acesso não permitido." }, { status: 403, headers });
    if (code === "COUPON_PAYOUT_NOT_FOUND") return NextResponse.json({ error: "Cupom não encontrado nesta loja." }, { status: 404, headers });
    if (code === "COUPON_CUSTOMER_REDEMPTION_NOT_AVAILABLE") return NextResponse.json({ error: "Este prêmio não está mais disponível para resgate pelo consumidor." }, { status: 409, headers });
    if (code === "STORE_PIX_KEY_NOT_VALIDATED") return NextResponse.json({ error: "A chave Pix da loja ainda não teve a titularidade confirmada pelo Administrador Geral. O repasse está temporariamente indisponível." }, { status: 409, headers });
    if (code === "COUPON_CUSTOMER_PIX_KEY_INVALID") return NextResponse.json({ error: "A chave Pix do consumidor não corresponde ao tipo informado." }, { status: 400, headers });
    if (code === "COUPON_PAYOUT_METHOD_INVALID") return NextResponse.json({ error: "A modalidade de resgate não corresponde aos dados enviados." }, { status: 400, headers });
    if (code === "COUPON_PAYOUT_ALREADY_EXISTS") return NextResponse.json({ error: "O prêmio ainda possui uma transferência ativa ou inconclusiva. Atualize a situação antes de solicitar novamente." }, { status: 409, headers });
    if (code === "COUPON_PAYOUT_PREVIOUS_TRANSFER_NOT_TERMINAL") return NextResponse.json({ error: "O Asaas ainda não confirmou o cancelamento ou a falha definitiva da transferência anterior. O prêmio permanece protegido e nenhuma nova transferência foi criada." }, { status: 409, headers });
    if (code === "COUPON_PAYOUT_PROVIDER_REJECTED") return NextResponse.json({ error: "O Asaas recusou a transferência. A falha foi registrada e nenhum Pix foi criado. Atualize a situação e confira o saldo antes de tentar novamente." }, { status: 422, headers });
    const prismaCode = error && typeof error === "object" && "code" in error ? String(error.code) : "";
    if (prismaCode === "P2002") return NextResponse.json({ error: "Este cupom já possui uma solicitação de pagamento. Atualize a consulta antes de tentar novamente." }, { status: 409, headers });
    return NextResponse.json({ error: "Não foi possível iniciar a transferência. O estado será preservado para conciliação; consulte o cupom antes de repetir." }, { status: 502, headers });
  }
}

import { NextRequest, NextResponse } from "next/server";
import { getSessionUser, SESSION_COOKIE, authPrisma } from "@/lib/auth/session";
import { POST as processTransferWebhook } from "@/app/api/payments/asaas/transfers/webhook/route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store, private" };
type RouteContext = { params: Promise<{ publicCode: string }> };

function validOrigin(request: NextRequest) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  if (!origin || !host) return false;
  try {
    const parsed = new URL(origin);
    return ["http:", "https:"].includes(parsed.protocol) && parsed.host.toLowerCase() === host.toLowerCase();
  } catch { return false; }
}

/**
 * Refreshes only the already-created Asaas transfer associated with this store coupon.
 * It never creates or retries a transfer.
 */
export async function POST(request: NextRequest, context: RouteContext) {
  if (!validOrigin(request)) {
    return NextResponse.json({ error: "Requisição inválida." }, { status: 403, headers });
  }
  const user = await getSessionUser(request.cookies.get(SESSION_COOKIE)?.value);
  if (!user) return NextResponse.json({ error: "É necessário entrar na conta." }, { status: 401, headers });
  if (user.role !== "CASHIER" || user.status !== "ACTIVE" || user.mustChangePassword || !user.storeId) {
    return NextResponse.json({ error: "Acesso operacional não autorizado." }, { status: 403, headers });
  }

  const { publicCode } = await context.params;
  if (!/^[A-Za-z0-9_-]{24}$/.test(publicCode)) {
    return NextResponse.json({ error: "Cupom não encontrado nesta loja." }, { status: 404, headers });
  }

  try {
    const coupon = await authPrisma.coupon.findFirst({
      where: { publicCode, storeId: user.storeId },
      select: {
        payout: {
          select: {
            id: true,
            externalReference: true,
            providerTransferId: true,
            transferAttempts: {
              orderBy: { attemptNumber: "desc" },
              take: 1,
              select: { id: true, providerTransferId: true, externalReference: true },
            },
          },
        },
      },
    });
    const payout = coupon?.payout;
    const attempt = payout?.transferAttempts[0];
    if (!payout || !attempt) {
      return NextResponse.json({ error: "Não existe transferência registrada para este cupom." }, { status: 404, headers });
    }
    const transferId = attempt.providerTransferId ?? payout.providerTransferId;
    if (!transferId) {
      return NextResponse.json({
        error: "O Asaas ainda não forneceu um identificador de transferência para esta solicitação. Nenhum novo Pix foi enviado. É necessária uma conciliação administrativa.",
        requiresAdminReview: true,
      }, { status: 409, headers });
    }
    if (attempt.externalReference !== payout.externalReference) {
      return NextResponse.json({ error: "A referência da tentativa diverge do prêmio registrado." }, { status: 409, headers });
    }

    const token = process.env.ASAAS_WEBHOOK_TOKEN?.trim();
    if (!token || token.length < 32) {
      return NextResponse.json({ error: "A integração de notificações Asaas não está configurada." }, { status: 503, headers });
    }

    const internalRequest = new NextRequest("https://internal.invalid/api/payments/asaas/transfers/webhook", {
      method: "POST",
      headers: { "content-type": "application/json", "asaas-access-token": token },
      body: JSON.stringify({
        id: "cashier_refresh_" + crypto.randomUUID(),
        event: "TRANSFER_PENDING",
        transfer: { id: transferId, externalReference: payout.externalReference },
      }),
    });
    const processed = await processTransferWebhook(internalRequest);
    const result = await processed.json().catch(() => ({})) as { outcome?: string; error?: string };
    if (!processed.ok) {
      return NextResponse.json({
        error: result.error ?? "Não foi possível consultar e atualizar a transferência no Asaas.",
      }, { status: processed.status, headers });
    }

    return NextResponse.json({
      refreshed: true,
      outcome: result.outcome ?? "UPDATED",
      message: "A situação foi consultada diretamente no Asaas. Nenhuma nova transferência foi criada.",
    }, { headers });
  } catch {
    return NextResponse.json({ error: "Não foi possível consultar o Asaas agora. A solicitação original foi preservada e nenhum novo Pix foi enviado." }, { status: 502, headers });
  }
}

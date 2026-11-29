import { NextRequest, NextResponse } from "next/server";
import { authPrisma } from "@/lib/auth/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store, public, max-age=0" };

type RouteContext = { params: Promise<{ publicCode: string }> };

export async function GET(_request: NextRequest, context: RouteContext) {
  const { publicCode } = await context.params;
  if (!/^[A-Za-z0-9_-]{24}$/.test(publicCode)) {
    return NextResponse.json({ error: "Cupom não encontrado." }, { status: 404, headers });
  }

  try {
    const coupon = await authPrisma.coupon.findUnique({
      where: { publicCode },
      select: {
        publicCode: true,
        purchaseAmountCents: true,
        status: true,
        issuedAt: true,
        drawnAt: true,
        customerRedemptionDeadline: true,
        redeemedAt: true,
        store: { select: { name: true } },
        batch: { select: { sequenceNumber: true, status: true, completedAt: true, storeId: true, averagePurchaseAmountCents: true } },
      },
    });
    if (!coupon) return NextResponse.json({ error: "Cupom não encontrado." }, { status: 404, headers });

    return NextResponse.json({
      coupon: {
        code: coupon.publicCode,
        purchaseAmountCents: coupon.purchaseAmountCents,
        prizeAmountCents: coupon.batch.averagePurchaseAmountCents
          ?? (coupon.batch.storeId === null && coupon.batch.status === "DRAWN" ? coupon.purchaseAmountCents : null),
        status: coupon.status,
        issuedAt: coupon.issuedAt.toISOString(),
        drawnAt: coupon.drawnAt?.toISOString() ?? null,
        redemptionDeadline: coupon.customerRedemptionDeadline?.toISOString() ?? null,
        redeemedAt: coupon.redeemedAt?.toISOString() ?? null,
        storeName: coupon.store.name,
        batchNumber: coupon.batch.sequenceNumber,
        batchStatus: coupon.batch.status,
        batchCompletedAt: coupon.batch.completedAt?.toISOString() ?? null,
      },
    }, { headers });
  } catch {
    return NextResponse.json({ error: "Não foi possível consultar o cupom agora. Tente novamente." }, { status: 500, headers });
  }
}

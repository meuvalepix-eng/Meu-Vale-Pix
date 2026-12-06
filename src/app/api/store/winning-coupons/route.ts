import { NextRequest, NextResponse } from "next/server";
import { authPrisma, getSessionUser, SESSION_COOKIE } from "@/lib/auth/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store, private" };

export async function GET(request: NextRequest) {
  const user = await getSessionUser(request.cookies.get(SESSION_COOKIE)?.value);
  if (!user) return NextResponse.json({ error: "É necessário entrar na conta." }, { status: 401, headers });
  if (user.role !== "STORE_ADMIN" || user.mustChangePassword) {
    return NextResponse.json({ error: "Acesso não permitido." }, { status: 403, headers });
  }

  try {
    const store = await authPrisma.store.findUnique({
      where: { adminUserId: user.id },
      select: { id: true },
    });
    if (!store) return NextResponse.json({ error: "Loja não encontrada." }, { status: 404, headers });

    const coupons = await authPrisma.coupon.findMany({
      where: {
        storeId: store.id,
        status: "WINNER",
        drawnAt: { not: null },
        batch: { status: "DRAWN" },
      },
      orderBy: [{ drawnAt: "desc" }, { id: "desc" }],
      select: {
        id: true,
        publicCode: true,
        drawnAt: true,
        batch: { select: { sequenceNumber: true } },
        payout: { select: { status: true, providerFailureReason: true, updatedAt: true } },
      },
    });

    const items = coupons.map((coupon) => ({
      id: coupon.id,
      code: coupon.publicCode,
      drawnAt: coupon.drawnAt?.toISOString() ?? null,
      batchNumber: coupon.batch.sequenceNumber,
      payoutStatus: coupon.payout?.status ?? "NOT_REQUESTED",
      updatedAt: coupon.payout?.updatedAt.toISOString() ?? null,
    }));

    const pending = items.filter((item) =>
      item.payoutStatus === "NOT_REQUESTED" ||
      item.payoutStatus === "PENDING" ||
      item.payoutStatus === "PROCESSING" ||
      item.payoutStatus === "UNKNOWN"
    );
    const failed = items.filter((item) => item.payoutStatus === "FAILED");

    return NextResponse.json({
      pendingCount: pending.length,
      failedCount: failed.length,
      pending,
      failed,
    }, { headers });
  } catch {
    return NextResponse.json({ error: "Não foi possível consultar os bilhetes premiados desta loja." }, { status: 500, headers });
  }
}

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
        drawnAt: { not: null },
        batch: { status: "DRAWN" },
      },
      orderBy: [{ drawnAt: "desc" }, { id: "desc" }],
      select: {
        id: true,
        publicCode: true,
        drawnAt: true,
        batch: { select: { sequenceNumber: true } },
        payout: { select: { status: true } },
      },
    });

    const pendingWinners = coupons
      .filter((coupon) => coupon.payout?.status !== "PAID")
      .map((coupon) => ({
        id: coupon.id,
        code: coupon.publicCode,
        drawnAt: coupon.drawnAt?.toISOString() ?? null,
        batchNumber: coupon.batch.sequenceNumber,
      }));

    return NextResponse.json({
      count: pendingWinners.length,
      coupons: pendingWinners,
    }, { headers });
  } catch {
    return NextResponse.json({ error: "Não foi possível consultar os bilhetes premiados desta loja." }, { status: 500, headers });
  }
}

import { NextRequest, NextResponse } from "next/server";
import { authPrisma, getSessionUser, SESSION_COOKIE } from "@/lib/auth/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store, private" };

export async function GET(request: NextRequest) {
  const user = await getSessionUser(request.cookies.get(SESSION_COOKIE)?.value);
  if (!user) return NextResponse.json({ error: "É necessário entrar na conta." }, { status: 401, headers });
  if (user.role !== "CASHIER" || user.mustChangePassword) return NextResponse.json({ error: "Acesso não permitido." }, { status: 403, headers });

  const assignments = await authPrisma.eventOperator.findMany({
    where: { userId: user.id, active: true, event: { status: "ACTIVE" } },
    select: {
      event: {
        select: {
          id: true, name: true, description: true, status: true, mode: true, startsAt: true, endsAt: true,
          prizes: {
            where: { status: "ACTIVE", queue: { is: { status: "ACTIVE" } } },
            orderBy: { createdAt: "asc" },
            select: {
              id: true, name: true, description: true, imageUrl: true, prizeType: true,
              declaredValueCents: true, redemptionInstructions: true, fundingSource: true, participationMode: true,
              paidPriceCents: true, targetGroupSize: true, winnersPerGroup: true,
              queue: {
                select: {
                  id: true, status: true,
                  groups: {
                    where: { status: "OPEN" }, take: 1, orderBy: { sequence: "desc" },
                    select: { id: true, sequence: true, targetGroupSize: true, eligibleCount: true },
                  },
                },
              },
            },
          },
        },
      },
    },
  });
  return NextResponse.json({ events: assignments.map((assignment) => assignment.event) }, { headers });
}

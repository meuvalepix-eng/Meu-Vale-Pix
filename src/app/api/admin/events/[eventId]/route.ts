import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { hashPassword } from "@/lib/auth/password";
import { authPrisma, getSessionUser, SESSION_COOKIE } from "@/lib/auth/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store, private" };
type Context = { params: Promise<{ eventId: string }> };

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

const patchSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  description: z.string().trim().max(4000).nullable().optional(),
  startsAt: z.string().datetime().nullable().optional(),
  endsAt: z.string().datetime().nullable().optional(),
  status: z.enum(["ACTIVE", "PAUSED", "CLOSED", "ARCHIVED"]).optional(),
  operatorFullName: z.string().trim().min(3).max(120).optional(),
  operatorUsername: z.string().trim().min(3).max(24).regex(/^[A-Za-z0-9_.-]+$/).optional(),
  operatorPassword: z.string().min(6).max(1024).optional(),
}).strict().refine((value) => Object.keys(value).length > 0, "Informe ao menos um campo para alterar.");

export async function PATCH(request: NextRequest, context: Context) {
  if (!validOrigin(request)) return NextResponse.json({ error: "Requisição inválida." }, { status: 403, headers });
  const auth = await requireAdmin(request);
  if (auth.response) return auth.response;
  const { eventId } = await context.params;
  let body: unknown;
  try { body = await request.json(); }
  catch { return NextResponse.json({ error: "Dados inválidos." }, { status: 400, headers }); }
  const parsed = patchSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Dados de edição inválidos." }, { status: 400, headers });

  let operatorPasswordHash: string | null = null;
  if (parsed.data.operatorPassword) operatorPasswordHash = await hashPassword(parsed.data.operatorPassword);

  try {
    const event = await authPrisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Event" WHERE "id" = ${eventId} FOR UPDATE`;
      await tx.$queryRaw`SELECT "id" FROM "EventQueue" WHERE "eventId" = ${eventId} ORDER BY "id" FOR UPDATE`;
      const previous = await tx.event.findUnique({
        where: { id: eventId },
        include: { operator: { include: { user: { select: { username: true } } } } },
      });
      if (!previous) return null;
      const startsAt = parsed.data.startsAt === undefined ? previous.startsAt : parsed.data.startsAt ? new Date(parsed.data.startsAt) : null;
      const endsAt = parsed.data.endsAt === undefined ? previous.endsAt : parsed.data.endsAt ? new Date(parsed.data.endsAt) : null;
      if (startsAt && endsAt && endsAt <= startsAt) throw new Error("EVENT_DATE_RANGE_INVALID");
      if ((previous.status === "CLOSED" || previous.status === "ARCHIVED") && parsed.data.status === "ACTIVE") {
        throw new Error("EVENT_CANNOT_REOPEN");
      }
      const updated = await tx.event.update({
        where: { id: eventId },
        data: {
          ...(parsed.data.name !== undefined ? { name: parsed.data.name } : {}),
          ...(parsed.data.description !== undefined ? { description: parsed.data.description } : {}),
          ...(parsed.data.startsAt !== undefined ? { startsAt } : {}),
          ...(parsed.data.endsAt !== undefined ? { endsAt } : {}),
          ...(parsed.data.status !== undefined ? { status: parsed.data.status } : {}),

        },
        include: { operator: { include: { user: { select: { id: true, username: true, fullName: true } } } } },
      });
      if (previous.operator && (parsed.data.operatorFullName !== undefined || parsed.data.operatorUsername !== undefined || operatorPasswordHash)) {
        await tx.user.update({
          where: { id: previous.operator.userId },
          data: {
            ...(parsed.data.operatorFullName !== undefined ? { fullName: parsed.data.operatorFullName } : {}),
            ...(parsed.data.operatorUsername !== undefined ? { username: parsed.data.operatorUsername.toLowerCase() } : {}),
            ...(operatorPasswordHash ? { passwordHash: operatorPasswordHash, mustChangePassword: true } : {}),
          },
        });
        if (operatorPasswordHash) {
          await tx.session.updateMany({ where: { userId: previous.operator.userId, revokedAt: null }, data: { revokedAt: new Date() } });
        }
      }
      if (parsed.data.status) {
        const queueStatus = parsed.data.status === "PAUSED" ? "PAUSED"
          : parsed.data.status === "CLOSED" ? "CLOSED"
          : parsed.data.status === "ARCHIVED" ? "ARCHIVED" : "ACTIVE";
        await tx.eventQueue.updateMany({
          where: { eventId, ...(parsed.data.status === "ACTIVE" ? { status: "PAUSED" } : { status: { in: ["ACTIVE", "PAUSED"] } }) },
          data: { status: queueStatus },
        });
      }
      await tx.auditEvent.create({
        data: {
          actorId: auth.user.id,
          action: "EVENT_UPDATED",
          entityType: "Event",
          entityId: eventId,
          metadata: {
            before: { name: previous.name, description: previous.description, startsAt: previous.startsAt?.toISOString() ?? null, endsAt: previous.endsAt?.toISOString() ?? null, status: previous.status, operatorUserId: previous.operator?.userId ?? null, operatorUsername: previous.operator?.user.username ?? null },
            after: { ...parsed.data, operatorPassword: parsed.data.operatorPassword ? "[ALTERADA]" : undefined },
          },
        },
      });
      return updated;
    });
    if (!event) return NextResponse.json({ error: "Evento não encontrado." }, { status: 404, headers });
    return NextResponse.json({ event }, { headers });
  } catch (error) {
    if (error instanceof Error && error.message === "EVENT_DATE_RANGE_INVALID") return NextResponse.json({ error: "A data final deve ser posterior à data inicial." }, { status: 400, headers });
    if (error instanceof Error && error.message === "EVENT_CANNOT_REOPEN") return NextResponse.json({ error: "Evento encerrado ou arquivado não pode ser reativado. Crie outro evento a partir das configurações." }, { status: 409, headers });
    return NextResponse.json({ error: "Não foi possível atualizar o evento." }, { status: 500, headers });
  }
}

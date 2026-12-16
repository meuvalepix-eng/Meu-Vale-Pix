import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { hashPassword } from "@/lib/auth/password";
import { authPrisma, getSessionUser, SESSION_COOKIE } from "@/lib/auth/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store, private" };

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

const createSchema = z.object({
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(4000).nullable().optional(),
  startsAt: z.string().datetime().nullable().optional(),
  endsAt: z.string().datetime().nullable().optional(),
  operatorFullName: z.string().trim().min(3).max(120),
  operatorUsername: z.string().trim().min(3).max(24).regex(/^[A-Za-z0-9_.-]+$/),
  operatorPassword: z.string().min(6).max(1024),
}).strict().refine((value) => !value.startsAt || !value.endsAt || new Date(value.endsAt) > new Date(value.startsAt), {
  message: "A data final deve ser posterior à data inicial.",
  path: ["endsAt"],
});

export async function GET(request: NextRequest) {
  const auth = await requireAdmin(request);
  if (auth.response) return auth.response;
  const events = await authPrisma.event.findMany({
    orderBy: [{ createdAt: "desc" }],
    include: {
      operator: { include: { user: { select: { id: true, username: true, fullName: true, status: true } } } },
      prizes: { orderBy: { createdAt: "asc" }, include: { queue: { include: { groups: { orderBy: { sequence: "desc" }, take: 1 } } } } },
    },
  });
  return NextResponse.json({ events }, { headers });
}

export async function POST(request: NextRequest) {
  if (!validOrigin(request)) return NextResponse.json({ error: "Requisição inválida." }, { status: 403, headers });
  const auth = await requireAdmin(request);
  if (auth.response) return auth.response;
  let body: unknown;
  try { body = await request.json(); }
  catch { return NextResponse.json({ error: "Dados inválidos." }, { status: 400, headers }); }
  const parsed = createSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Informe os dados do evento e as credenciais do operador." }, { status: 400, headers });

  try {
    const passwordHash = await hashPassword(parsed.data.operatorPassword);
    const event = await authPrisma.$transaction(async (tx) => {
      const operator = await tx.user.create({
        data: {
          username: parsed.data.operatorUsername.toLowerCase(),
          fullName: parsed.data.operatorFullName,
          passwordHash,
          role: "CASHIER",
          status: "ACTIVE",
          mustChangePassword: true,
        },
        select: { id: true, username: true, fullName: true },
      });
      const created = await tx.event.create({
        data: {
          name: parsed.data.name,
          description: parsed.data.description ?? null,
          startsAt: parsed.data.startsAt ? new Date(parsed.data.startsAt) : null,
          endsAt: parsed.data.endsAt ? new Date(parsed.data.endsAt) : null,
          createdById: auth.user.id,
          operator: { create: { userId: operator.id } },
        },
        include: { operator: { include: { user: { select: { id: true, username: true, fullName: true } } } } },
      });
      await tx.auditEvent.create({
        data: {
          actorId: auth.user.id,
          action: "EVENT_CREATED",
          entityType: "Event",
          entityId: created.id,
          metadata: { name: created.name, operatorUserId: operator.id, operatorUsername: operator.username },
        },
      });
      return created;
    });
    return NextResponse.json({ event }, { status: 201, headers });
  } catch (error) {
    if (typeof error === "object" && error !== null && "code" in error && error.code === "P2002") {
      return NextResponse.json({ error: "Já existe um usuário com esse login. Escolha outro nome de usuário." }, { status: 409, headers });
    }
    return NextResponse.json({ error: "Não foi possível criar o evento e o usuário operador." }, { status: 500, headers });
  }
}

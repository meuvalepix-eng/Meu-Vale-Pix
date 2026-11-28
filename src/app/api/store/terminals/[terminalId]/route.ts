import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { authPrisma, getSessionUser, SESSION_COOKIE } from "@/lib/auth/session";
import { hashPassword } from "@/lib/auth/password";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store, private" };
type RouteContext = { params: Promise<{ terminalId: string }> };

const statusSchema = z.object({ status: z.enum(["ACTIVE", "BLOCKED"]) }).strict();
const passwordSchema = z.object({ password: z.string().min(8).max(1024) }).strict();

async function requireStoreAdmin(request: NextRequest) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host")?.trim().toLowerCase();
  if (!origin || !host) return { response: NextResponse.json({ error: "Requisição inválida." }, { status: 403, headers }) };
  try {
    const parsed = new URL(origin);
    if (!["http:", "https:"].includes(parsed.protocol) || parsed.host.toLowerCase() !== host) {
      return { response: NextResponse.json({ error: "Requisição inválida." }, { status: 403, headers }) };
    }
  } catch {
    return { response: NextResponse.json({ error: "Requisição inválida." }, { status: 403, headers }) };
  }

  const user = await getSessionUser(request.cookies.get(SESSION_COOKIE)?.value);
  if (!user) return { response: NextResponse.json({ error: "É necessário entrar na conta." }, { status: 401, headers }) };
  if (user.role !== "STORE_ADMIN" || user.mustChangePassword) {
    return { response: NextResponse.json({ error: "Acesso não permitido." }, { status: 403, headers }) };
  }
  const store = await authPrisma.store.findUnique({
    where: { adminUserId: user.id },
    select: { id: true, status: true },
  });
  if (!store || store.status !== "ACTIVE") {
    return { response: NextResponse.json({ error: "Loja não encontrada ou inativa." }, { status: 403, headers }) };
  }
  return { user, store };
}

async function getTerminalId(context: RouteContext) {
  const { terminalId } = await context.params;
  return /^[A-Za-z0-9_-]{8,100}$/.test(terminalId) ? terminalId : null;
}

export async function PATCH(request: NextRequest, context: RouteContext) {
  const auth = await requireStoreAdmin(request);
  if (auth.response) return auth.response;
  const terminalId = await getTerminalId(context);
  if (!terminalId) return NextResponse.json({ error: "Acesso não encontrado." }, { status: 404, headers });

  let body: unknown;
  try { body = await request.json(); }
  catch { return NextResponse.json({ error: "Dados inválidos." }, { status: 400, headers }); }
  const parsed = statusSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Situação inválida." }, { status: 400, headers });

  try {
    const terminal = await authPrisma.$transaction(async (tx) => {
      const current = await tx.user.findFirst({
        where: { id: terminalId, storeId: auth.store.id, role: "CASHIER" },
        select: { id: true, username: true, status: true },
      });
      if (!current) throw new Error("TERMINAL_NOT_FOUND");
      const updated = await tx.user.update({
        where: { id: current.id },
        data: { status: parsed.data.status },
        select: { id: true, username: true, status: true },
      });
      if (parsed.data.status === "BLOCKED") {
        await tx.session.updateMany({
          where: { userId: current.id, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      }
      await tx.auditEvent.create({ data: {
        actorId: auth.user.id,
        action: parsed.data.status === "BLOCKED" ? "STORE_TERMINAL_BLOCKED" : "STORE_TERMINAL_ACTIVATED",
        entityType: "User",
        entityId: current.id,
        metadata: { storeId: auth.store.id, username: current.username, previousStatus: current.status, status: updated.status },
      } });
      return updated;
    });
    return NextResponse.json({ terminal, message: terminal.status === "BLOCKED" ? "Acesso bloqueado e sessões encerradas." : "Acesso reativado." }, { headers });
  } catch (error) {
    if (error instanceof Error && error.message === "TERMINAL_NOT_FOUND") {
      return NextResponse.json({ error: "Acesso não encontrado nesta loja." }, { status: 404, headers });
    }
    return NextResponse.json({ error: "Não foi possível atualizar o acesso." }, { status: 500, headers });
  }
}

export async function POST(request: NextRequest, context: RouteContext) {
  const auth = await requireStoreAdmin(request);
  if (auth.response) return auth.response;
  const terminalId = await getTerminalId(context);
  if (!terminalId) return NextResponse.json({ error: "Acesso não encontrado." }, { status: 404, headers });

  let body: unknown;
  try { body = await request.json(); }
  catch { return NextResponse.json({ error: "Dados inválidos." }, { status: 400, headers }); }
  const parsed = passwordSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "A senha temporária deve ter pelo menos 8 caracteres." }, { status: 400, headers });

  try {
    const passwordHash = await hashPassword(parsed.data.password);
    const terminal = await authPrisma.$transaction(async (tx) => {
      const current = await tx.user.findFirst({
        where: { id: terminalId, storeId: auth.store.id, role: "CASHIER" },
        select: { id: true, username: true },
      });
      if (!current) throw new Error("TERMINAL_NOT_FOUND");
      const updated = await tx.user.update({
        where: { id: current.id },
        data: { passwordHash, mustChangePassword: true, status: "ACTIVE" },
        select: { id: true, username: true, status: true },
      });
      await tx.session.updateMany({
        where: { userId: current.id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      await tx.auditEvent.create({ data: {
        actorId: auth.user.id,
        action: "STORE_TERMINAL_PASSWORD_RESET",
        entityType: "User",
        entityId: current.id,
        metadata: { storeId: auth.store.id, username: current.username, mustChangePassword: true },
      } });
      return updated;
    });
    return NextResponse.json({ terminal, message: "Senha redefinida. O operador deverá alterá-la no próximo acesso." }, { headers });
  } catch (error) {
    if (error instanceof Error && error.message === "TERMINAL_NOT_FOUND") {
      return NextResponse.json({ error: "Acesso não encontrado nesta loja." }, { status: 404, headers });
    }
    return NextResponse.json({ error: "Não foi possível redefinir a senha." }, { status: 500, headers });
  }
}

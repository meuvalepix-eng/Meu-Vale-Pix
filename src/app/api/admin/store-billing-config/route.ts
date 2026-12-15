import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { authPrisma, getSessionUser, SESSION_COOKIE } from "@/lib/auth/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store, private" };
const SETTING_KEY = "store_billing_daily_close_time";
const schema = z.object({
  closeTime: z.string().regex(/^(?:[01]\\d|2[0-3]):[0-5]\\d$/, "Informe o horário no formato HH:mm."),
}).strict();

async function requireAdmin(request: NextRequest) {
  const user = await getSessionUser(request.cookies.get(SESSION_COOKIE)?.value);
  if (!user) return { response: NextResponse.json({ error: "É necessário entrar na conta." }, { status: 401, headers }) };
  if (user.role !== "ADMIN" || user.mustChangePassword) {
    return { response: NextResponse.json({ error: "Acesso não permitido." }, { status: 403, headers }) };
  }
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
  const setting = await authPrisma.setting.findUnique({ where: { key: SETTING_KEY }, select: { value: true, updatedAt: true } });
  return NextResponse.json({
    config: {
      closeTime: setting?.value ?? null,
      timezone: "America/Sao_Paulo",
      configured: Boolean(setting),
    },
  }, { headers });
}

export async function PUT(request: NextRequest) {
  if (!validOrigin(request)) return NextResponse.json({ error: "Requisição inválida." }, { status: 403, headers });
  const auth = await requireAdmin(request);
  if (auth.response) return auth.response;
  let body: unknown;
  try { body = await request.json(); }
  catch { return NextResponse.json({ error: "Dados inválidos." }, { status: 400, headers }); }
  const parsed = schema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Informe o horário de fechamento no formato HH:mm." }, { status: 400, headers });

  try {
    const config = await authPrisma.$transaction(async (tx) => {
      const previous = await tx.setting.findUnique({ where: { key: SETTING_KEY }, select: { value: true } });
      const setting = await tx.setting.upsert({
        where: { key: SETTING_KEY },
        create: { key: SETTING_KEY, value: parsed.data.closeTime },
        update: { value: parsed.data.closeTime },
        select: { value: true, updatedAt: true },
      });
      if (previous?.value !== setting.value) {
        await tx.settingChange.create({
          data: {
            settingKey: SETTING_KEY,
            oldValue: previous?.value ?? null,
            newValue: setting.value,
            changedById: auth.user.id,
          },
        });
        await tx.auditEvent.create({
          data: {
            actorId: auth.user.id,
            action: "STORE_BILLING_CLOSE_TIME_UPDATED",
            entityType: "Setting",
            entityId: SETTING_KEY,
            metadata: { oldValue: previous?.value ?? null, newValue: setting.value, timezone: "America/Sao_Paulo" },
          },
        });
      }
      return setting;
    }, { isolationLevel: "Serializable" });
    return NextResponse.json({
      config: { closeTime: config.value, timezone: "America/Sao_Paulo", configured: true, updatedAt: config.updatedAt.toISOString() },
    }, { headers });
  } catch {
    return NextResponse.json({ error: "Não foi possível salvar o horário de fechamento financeiro." }, { status: 500, headers });
  }
}

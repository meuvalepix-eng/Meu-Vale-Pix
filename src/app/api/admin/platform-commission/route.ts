import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { authPrisma, getSessionUser, SESSION_COOKIE } from "@/lib/auth/session";
import { PLATFORM_COMMISSION_BANDS, type PlatformCommissionConfig } from "@/modules/benefits/issue-coupon";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store, private" };
const SETTING_KEY = "coupon.platform.commission.bands.v1";
const schema = z.object({
  ratesBasisPoints: z.array(z.number().int().min(1).max(10000)).length(7),
}).strict();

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

function parseConfig(value: string | undefined): PlatformCommissionConfig | null {
  if (!value) return null;
  try {
    const parsed = JSON.parse(value) as PlatformCommissionConfig;
    if (parsed.version !== 1 || !Array.isArray(parsed.ratesBasisPoints) || parsed.ratesBasisPoints.length !== 7
      || parsed.ratesBasisPoints.some((rate) => !Number.isSafeInteger(rate) || rate < 1 || rate > 10000)) return null;
    return parsed;
  } catch { return null; }
}

export async function GET(request: NextRequest) {
  const auth = await requireAdmin(request);
  if (auth.response) return auth.response;
  try {
    const setting = await authPrisma.setting.findUnique({ where: { key: SETTING_KEY } });
    const config = parseConfig(setting?.value);
    return NextResponse.json({
      configured: Boolean(config),
      bands: PLATFORM_COMMISSION_BANDS.map((band, index) => ({
        ...band,
        rateBasisPoints: config?.ratesBasisPoints[index] ?? null,
        percent: config ? config.ratesBasisPoints[index]! / 100 : null,
      })),
    }, { headers });
  } catch {
    return NextResponse.json({ error: "Não foi possível carregar as faixas de comissão." }, { status: 500, headers });
  }
}

export async function PUT(request: NextRequest) {
  if (!validOrigin(request)) return NextResponse.json({ error: "Requisição inválida." }, { status: 403, headers });
  const auth = await requireAdmin(request);
  if (auth.response) return auth.response;
  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Dados inválidos." }, { status: 400, headers }); }
  const parsed = schema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Preencha um percentual válido entre 0,01% e 100% em cada faixa." }, { status: 400, headers });

  const config: PlatformCommissionConfig = { version: 1, ratesBasisPoints: parsed.data.ratesBasisPoints };
  const value = JSON.stringify(config);
  try {
    await authPrisma.$transaction(async (tx) => {
      const previous = await tx.setting.findUnique({ where: { key: SETTING_KEY } });
      await tx.setting.upsert({
        where: { key: SETTING_KEY },
        create: { key: SETTING_KEY, value },
        update: { value },
      });
      await tx.settingChange.create({
        data: { settingKey: SETTING_KEY, oldValue: previous?.value ?? null, newValue: value, changedById: auth.user.id },
      });
      await tx.auditEvent.create({
        data: {
          actorId: auth.user.id,
          action: "PLATFORM_COUPON_COMMISSION_BANDS_UPDATED",
          entityType: "PlatformSetting",
          entityId: SETTING_KEY,
          metadata: { previous: parseConfig(previous?.value), current: config },
        },
      });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    return NextResponse.json({ configured: true, ratesBasisPoints: config.ratesBasisPoints }, { headers });
  } catch {
    return NextResponse.json({ error: "Não foi possível salvar a tabela de percentuais." }, { status: 500, headers });
  }
}

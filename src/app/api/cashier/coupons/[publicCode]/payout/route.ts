import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser, SESSION_COOKIE } from "@/lib/auth/session";
import { authPrisma } from "@/lib/auth/session";
import { startCouponPixPayout } from "@/modules/benefits/start-coupon-pix-payout";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store, private" };
type RouteContext = { params: Promise<{ publicCode: string }> };

const schema = z.union([
  z.object({ kind: z.literal("STORE_EXPIRED_CLAIM") }).strict(),
  z.object({ method: z.literal("GOODS") }).strict(),
  z.object({
    method: z.literal("PIX"),
    customerPix: z.object({
      pixKey: z.string().trim().min(3).max(200),
      pixKeyType: z.enum(["CPF", "CNPJ", "EMAIL", "PHONE", "EVP"]),
    }).strict(),
  }).strict(),
]);

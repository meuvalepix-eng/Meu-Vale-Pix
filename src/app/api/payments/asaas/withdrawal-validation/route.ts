import { timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { authPrisma } from "@/lib/auth/session";
import { decryptStorePixKey } from "@/lib/wallet/store-pix-key";
import { normalizePixKeyForComparison, type PixKeyType } from "@/lib/wallet/pix-key";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type ValidationPayload = {
  type?: string;
  transfer?: {
    id?: string;
    status?: string;
    value?: number;
    operationType?: string;
    bankAccount?: { pixAddressKey?: string | null } | null;
  };
};

function validToken(received: string | null, expected: string) {
  if (!received) return false;
  const a = Buffer.from(received);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

function reply(status: "APPROVED" | "REFUSED", refuseReason?: string) {
  return NextResponse.json(
    status === "APPROVED" ? { status } : { status, refuseReason },
    { headers: { "Cache-Control": "no-store" } },
  );
}

/**
 * Asaas withdrawal authorization is a separate webhook from transfer status
 * notifications. Approve only a transfer already persisted by this platform
 * and whose amount and Pix destination match the immutable attempt record.
 */
export async function POST(request: NextRequest) {
  const token = process.env.ASAAS_WEBHOOK_TOKEN?.trim();
  if (!token || token.length < 32) {
    return reply("REFUSED", "Validação de saque não configurada.");
  }
  if (!validToken(request.headers.get("asaas-access-token"), token)) {
    return reply("REFUSED", "Token de validação inválido.");
  }

  let payload: ValidationPayload;
  try {
    payload = await request.json() as ValidationPayload;
  } catch {
    return reply("REFUSED", "Payload inválido.");
  }

  if (payload.type !== "TRANSFER" || !payload.transfer?.id) {
    return reply("REFUSED", "Tipo ou identificador de operação não reconhecido.");
  }

  const transfer = payload.transfer;
  if (transfer.operationType?.toUpperCase() !== "PIX"
    || !Number.isFinite(transfer.value)
    || (transfer.value ?? 0) <= 0) {
    return reply("REFUSED", "A operação não corresponde a uma transferência Pix válida.");
  }

  try {
    const attempt = await authPrisma.couponPayoutTransferAttempt.findUnique({
      where: { providerTransferId: transfer.id },
      include: {
        payout: {
          select: {
            id: true,
            status: true,
            amountCents: true,
            provider: true,
          },
        },
      },
    });

    if (!attempt || !attempt.pixKeyCiphertext || !attempt.pixKeyType) {
      // The create response and this callback can race. Ask Asaas to retry
      // instead of authorizing an unlinked transfer or rejecting a valid one.
      return NextResponse.json(
        { error: "A transferência ainda não foi vinculada à tentativa interna." },
        { status: 503, headers: { "Cache-Control": "no-store" } },
      );
    }

    const destination = transfer.bankAccount?.pixAddressKey;
    const expectedKey = normalizePixKeyForComparison(
      decryptStorePixKey(attempt.pixKeyCiphertext),
      attempt.pixKeyType as PixKeyType,
    );
    const receivedKey = typeof destination === "string"
      ? normalizePixKeyForComparison(destination, attempt.pixKeyType as PixKeyType)
      : "";

    const valid = attempt.status === "PROCESSING"
      && ["PROCESSING", "UNKNOWN"].includes(attempt.payout.status)
      && attempt.payout.provider === "ASAAS"
      && Math.round((transfer.value ?? 0) * 100) === attempt.amountCents
      && attempt.amountCents === attempt.payout.amountCents
      && Boolean(receivedKey)
      && expectedKey === receivedKey;

    if (!valid) {
      await authPrisma.auditEvent.create({
        data: {
          action: "ASAAS_WITHDRAWAL_VALIDATION_REFUSED",
          entityType: "CouponPayoutTransferAttempt",
          entityId: attempt.id,
          metadata: {
            payoutId: attempt.payoutId,
            transferId: transfer.id,
            reason: "TRANSFER_DATA_MISMATCH",
            amountCents: Math.round((transfer.value ?? 0) * 100),
            expectedAmountCents: attempt.amountCents,
            provider: "ASAAS",
          },
        },
      });
      return reply("REFUSED", "Valor, destino ou situação da transferência diverge do registro interno.");
    }

    if (!attempt.authorizedAt) {
      const updated = await authPrisma.couponPayoutTransferAttempt.updateMany({
        where: {
          id: attempt.id,
          providerTransferId: transfer.id,
          status: "PROCESSING",
          authorizedAt: null,
        },
        data: {
          authorizedAt: new Date(),
          authorizationReason: "Aprovado pelo webhook de validação do Asaas após conferência de valor e chave Pix.",
        },
      });
      if (updated.count !== 1) {
        // A concurrent duplicate may already have authorized the same attempt.
        const current = await authPrisma.couponPayoutTransferAttempt.findUnique({
          where: { id: attempt.id },
          select: { authorizedAt: true, status: true, providerTransferId: true },
        });
        if (!current?.authorizedAt || current.status !== "PROCESSING" || current.providerTransferId !== transfer.id) {
          return reply("REFUSED", "A tentativa mudou durante a validação.");
        }
      }
      await authPrisma.auditEvent.create({
        data: {
          action: "ASAAS_WITHDRAWAL_VALIDATION_APPROVED",
          entityType: "CouponPayoutTransferAttempt",
          entityId: attempt.id,
          metadata: {
            payoutId: attempt.payoutId,
            transferId: transfer.id,
            attemptNumber: attempt.attemptNumber,
            amountCents: attempt.amountCents,
            provider: "ASAAS",
          },
        },
      });
    }

    return reply("APPROVED");
  } catch {
    // A transient database/decryption failure is not a business refusal.
    // Return a retryable server error and never approve without verification.
    return NextResponse.json(
      { error: "Falha temporária ao validar a transferência." },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}

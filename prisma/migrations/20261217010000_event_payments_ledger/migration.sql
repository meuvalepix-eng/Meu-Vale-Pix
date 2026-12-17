CREATE TYPE "EventPaymentStatus" AS ENUM ('PENDING', 'CONFIRMED', 'EXPIRED', 'CANCELLED', 'FAILED');

CREATE TABLE "EventPayment" (
  "id" TEXT NOT NULL,
  "eventId" TEXT NOT NULL,
  "prizeId" TEXT NOT NULL,
  "queueId" TEXT NOT NULL,
  "issuedByUserId" TEXT NOT NULL,
  "amountCents" INTEGER NOT NULL,
  "idempotencyKey" TEXT NOT NULL,
  "externalReference" TEXT NOT NULL,
  "provider" TEXT NOT NULL DEFAULT 'ASAAS',
  "providerPaymentId" TEXT,
  "providerQrCodeId" TEXT,
  "providerStatus" TEXT,
  "pixCopyPaste" TEXT,
  "pixQrCodeBase64" TEXT,
  "status" "EventPaymentStatus" NOT NULL DEFAULT 'PENDING',
  "expiresAt" TIMESTAMP(3),
  "confirmedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "EventPayment_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "EventPayment_queueId_eventId_prizeId_fkey"
    FOREIGN KEY ("queueId", "eventId", "prizeId")
    REFERENCES "EventQueue"("id", "eventId", "prizeId")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "EventPayment_issuedByUserId_fkey"
    FOREIGN KEY ("issuedByUserId") REFERENCES "User"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "EventPayment_amountCents_check" CHECK ("amountCents" > 0),
  CONSTRAINT "EventPayment_confirmedAt_check" CHECK (
    ("status" = 'CONFIRMED' AND "confirmedAt" IS NOT NULL)
    OR ("status" <> 'CONFIRMED' AND "confirmedAt" IS NULL)
  )
);

CREATE UNIQUE INDEX "EventPayment_idempotencyKey_key" ON "EventPayment"("idempotencyKey");
CREATE UNIQUE INDEX "EventPayment_externalReference_key" ON "EventPayment"("externalReference");
CREATE UNIQUE INDEX "EventPayment_providerPaymentId_key" ON "EventPayment"("providerPaymentId");
CREATE UNIQUE INDEX "EventPayment_providerQrCodeId_key" ON "EventPayment"("providerQrCodeId");
CREATE INDEX "EventPayment_eventId_status_createdAt_idx" ON "EventPayment"("eventId", "status", "createdAt");
CREATE INDEX "EventPayment_queueId_status_createdAt_idx" ON "EventPayment"("queueId", "status", "createdAt");
CREATE INDEX "EventPayment_issuedByUserId_createdAt_idx" ON "EventPayment"("issuedByUserId", "createdAt");
CREATE INDEX "EventPayment_status_updatedAt_idx" ON "EventPayment"("status", "updatedAt");

ALTER TABLE "EventCoupon" ADD COLUMN "eventPaymentId" TEXT;
CREATE UNIQUE INDEX "EventCoupon_eventPaymentId_key" ON "EventCoupon"("eventPaymentId");
ALTER TABLE "EventCoupon"
  ADD CONSTRAINT "EventCoupon_eventPaymentId_fkey"
  FOREIGN KEY ("eventPaymentId") REFERENCES "EventPayment"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "EventPaymentDistribution" (
  "id" TEXT NOT NULL,
  "paymentId" TEXT NOT NULL,
  "amountCents" INTEGER NOT NULL,
  "prizeShareCents" INTEGER NOT NULL,
  "organizerShareCents" INTEGER NOT NULL,
  "platformShareCents" INTEGER NOT NULL,
  "algorithmVersion" INTEGER NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "EventPaymentDistribution_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "EventPaymentDistribution_paymentId_fkey"
    FOREIGN KEY ("paymentId") REFERENCES "EventPayment"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "EventPaymentDistribution_amounts_check" CHECK (
    "amountCents" > 0
    AND "prizeShareCents" >= 0
    AND "organizerShareCents" >= 0
    AND "platformShareCents" >= 0
    AND "prizeShareCents" + "organizerShareCents" + "platformShareCents" = "amountCents"
    AND "algorithmVersion" > 0
  )
);
CREATE UNIQUE INDEX "EventPaymentDistribution_paymentId_key" ON "EventPaymentDistribution"("paymentId");
CREATE INDEX "EventPaymentDistribution_createdAt_idx" ON "EventPaymentDistribution"("createdAt");

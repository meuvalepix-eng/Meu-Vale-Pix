-- Persist the official participant number on every coupon.
-- Existing coupons are numbered deterministically within their original batch.
ALTER TABLE "Coupon" ADD COLUMN "luckyNumber" INTEGER;

WITH ranked AS (
  SELECT
    "id",
    ROW_NUMBER() OVER (
      PARTITION BY "batchId"
      ORDER BY "issuedAt" ASC, "id" ASC
    )::INTEGER AS "number"
  FROM "Coupon"
)
UPDATE "Coupon" AS coupon
SET "luckyNumber" = ranked."number"
FROM ranked
WHERE coupon."id" = ranked."id";

ALTER TABLE "Coupon" ALTER COLUMN "luckyNumber" SET NOT NULL;

CREATE UNIQUE INDEX "Coupon_batchId_luckyNumber_key"
ON "Coupon"("batchId", "luckyNumber");

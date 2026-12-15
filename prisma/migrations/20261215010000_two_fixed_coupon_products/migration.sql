-- Exactly two fixed product queues. Existing empty/new-install global state becomes Product A.
CREATE TYPE "CouponProductKey" AS ENUM ('PRODUCT_A', 'PRODUCT_B');

ALTER TABLE "CouponDrawConfig"
  ADD COLUMN "productKey" "CouponProductKey" NOT NULL DEFAULT 'PRODUCT_A',
  ADD COLUMN "priceCents" INTEGER NOT NULL DEFAULT 500,
  ADD COLUMN "active" BOOLEAN NOT NULL DEFAULT TRUE;

ALTER TABLE "CouponQueueState"
  ADD COLUMN "productKey" "CouponProductKey" NOT NULL DEFAULT 'PRODUCT_A';

ALTER TABLE "CouponBatch"
  ADD COLUMN "productKey" "CouponProductKey" NOT NULL DEFAULT 'PRODUCT_A',
  ADD COLUMN "priceCents" INTEGER NOT NULL DEFAULT 500;

ALTER TABLE "Coupon"
  ADD COLUMN "productKey" "CouponProductKey" NOT NULL DEFAULT 'PRODUCT_A';

ALTER TABLE "CouponDrawConfig"
  ADD CONSTRAINT "CouponDrawConfig_priceCents_check" CHECK ("priceCents" >= 100);

CREATE UNIQUE INDEX "CouponBatch_global_product_sequence_key"
  ON "CouponBatch"("productKey", "sequenceNumber") WHERE "storeId" IS NULL;

CREATE UNIQUE INDEX "CouponDrawConfig_productKey_key"
  ON "CouponDrawConfig"("productKey");
CREATE INDEX "Coupon_productKey_issuedAt_idx"
  ON "Coupon"("productKey", "issuedAt");

-- Seed exactly two active modalities with the current 250-coupon group baseline.
-- The Administrator can change these values; changes apply to the next group only.
INSERT INTO "CouponDrawConfig"
  ("id", "productKey", "priceCents", "active", "batchSize", "winnersPerBatch", "version", "updatedAt")
VALUES
  ('global', 'PRODUCT_A', 500, TRUE, 250, 1, 1, NOW()),
  ('product-b', 'PRODUCT_B', 1000, TRUE, 250, 1, 1, NOW())
ON CONFLICT ("id") DO UPDATE SET
  "productKey" = EXCLUDED."productKey",
  "priceCents" = EXCLUDED."priceCents",
  "active" = EXCLUDED."active",
  "batchSize" = EXCLUDED."batchSize",
  "winnersPerBatch" = EXCLUDED."winnersPerBatch";

-- Keep the existing global queue ID as Product A for backward compatibility.
UPDATE "CouponQueueState"
SET "productKey" = 'PRODUCT_A', "updatedAt" = NOW()
WHERE "id" = 'global';

-- Existing batches/coupons, if any, remain assigned to Product A.

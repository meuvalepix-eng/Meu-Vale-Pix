-- Exactly two fixed product queues. Existing empty/new-install global state becomes Product A.
CREATE TYPE "CouponProductKey" AS ENUM ('PRODUCT_A', 'PRODUCT_B');

ALTER TABLE "CouponDrawConfig"
  ADD COLUMN "productKey" "CouponProductKey" NOT NULL DEFAULT 'PRODUCT_A',
  ADD COLUMN "priceCents" INTEGER NOT NULL DEFAULT 500,
  ADD COLUMN "active" BOOLEAN NOT NULL DEFAULT TRUE;

ALTER TABLE "CouponQueueState"
  ADD COLUMN "productKey" "CouponProductKey" NOT NULL DEFAULT 'PRODUCT_A';

ALTER TABLE "CouponBatch"
  ADD COLUMN "productKey" "CouponProductKey" NOT NULL DEFAULT 'PRODUCT_A';

ALTER TABLE "Coupon"
  ADD COLUMN "productKey" "CouponProductKey" NOT NULL DEFAULT 'PRODUCT_A';

ALTER TABLE "CouponDrawConfig"
  ADD CONSTRAINT "CouponDrawConfig_priceCents_check" CHECK ("priceCents" >= 100);

ALTER TABLE "CouponBatch"
  ADD CONSTRAINT "CouponBatch_product_sequence_unique" UNIQUE ("productKey", "sequenceNumber");

CREATE UNIQUE INDEX "CouponQueueState_productKey_key"
  ON "CouponQueueState"("productKey");
CREATE UNIQUE INDEX "CouponDrawConfig_productKey_key"
  ON "CouponDrawConfig"("productKey");
CREATE INDEX "Coupon_productKey_issuedAt_idx"
  ON "Coupon"("productKey", "issuedAt");

-- Preserve the existing shared configuration as Product A and create Product B
-- with the same initial group rules. Product B starts enabled at R$ 10,00;
-- Product A starts enabled at R$ 5,00. Both can be changed by the administrator.
UPDATE "CouponDrawConfig"
SET "id" = 'product-a', "productKey" = 'PRODUCT_A', "priceCents" = 500, "active" = TRUE
WHERE "id" = 'global';

INSERT INTO "CouponDrawConfig"
  ("id", "productKey", "priceCents", "active", "batchSize", "winnersPerBatch", "version", "updatedById", "updatedAt")
SELECT
  'product-b', 'PRODUCT_B', 1000, TRUE, "batchSize", "winnersPerBatch", "version", "updatedById", NOW()
FROM "CouponDrawConfig"
WHERE "id" = 'product-a';

-- Rename the legacy global queue to Product A. Product B is created lazily
-- when its first valid coupon is issued.
UPDATE "CouponQueueState"
SET "id" = 'product-a', "productKey" = 'PRODUCT_A', "updatedAt" = NOW()
WHERE "id" = 'global';

-- Existing batches/coupons, if any, remain assigned to Product A.

-- Persist immutable per-coupon allocation values and the rule version.
-- Existing coupons are marked as legacy (version 0); their historical values
-- are not recalculated or represented as if they used the new 25/25/50 rule.
ALTER TABLE "Coupon"
  ADD COLUMN "allocationRuleVersion" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "storeShareCents" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "prizeShareCents" INTEGER NOT NULL DEFAULT 0;

ALTER TABLE "CouponBatch"
  ADD COLUMN "allocationRuleVersion" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "storeShareCents" BIGINT;

-- New issuances explicitly snapshot version 1 in application code.
-- Version 0 intentionally identifies historical rows whose allocation
-- cannot safely be reconstructed from the current schema alone.

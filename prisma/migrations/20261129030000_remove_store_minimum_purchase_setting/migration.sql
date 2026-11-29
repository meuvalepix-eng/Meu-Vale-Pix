ALTER TABLE "Store" DROP COLUMN "minimumPurchaseAmountCents";
ALTER TABLE "Coupon" DROP COLUMN "minimumPurchaseAmountCents";
DELETE FROM "Setting" WHERE "key" = 'coupon.platform.commission.bands.v1';

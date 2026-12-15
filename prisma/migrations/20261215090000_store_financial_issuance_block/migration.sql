-- A store remains blocked from issuing new coupons while any platform billing is unpaid.
ALTER TABLE "Store"
ADD COLUMN "billingBlockedAt" TIMESTAMP(3);

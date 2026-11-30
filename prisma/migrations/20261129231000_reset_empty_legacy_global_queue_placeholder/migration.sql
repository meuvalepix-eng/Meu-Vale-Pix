-- The legacy migration created an empty placeholder global batch with the old
-- hard-coded 100/1 rule. It is not a user-started lot: remove it so the first
-- shared lot snapshots the rule explicitly configured by the Administrator.
WITH empty_global AS (
  SELECT q."currentBatchId"
  FROM "CouponQueueState" q
  WHERE q."id" = 'global'
    AND q."currentBatchId" IS NOT NULL
    AND NOT EXISTS (
      SELECT 1 FROM "Coupon" c WHERE c."batchId" = q."currentBatchId"
    )
)
DELETE FROM "CouponBatch" b
USING empty_global e
WHERE b."id" = e."currentBatchId"
  AND b."storeId" IS NULL;

UPDATE "CouponQueueState"
SET
  "currentBatchId" = NULL,
  "currentBatchSequence" = 1,
  "currentBatchCount" = 0,
  "nextBatchSequence" = 1,
  "updatedAt" = NOW()
WHERE "id" = 'global'
  AND "currentBatchId" IS NULL;

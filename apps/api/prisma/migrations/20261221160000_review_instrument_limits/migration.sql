ALTER TABLE "instruments"
  ADD COLUMN "limits_reviewed" BOOLEAN NOT NULL DEFAULT false;

-- Preserve legacy custom ranges. The old defaults carry no evidence of review.
UPDATE "instruments"
SET "limits_reviewed" = true
WHERE "min_value" < "max_value"
  AND ("min_value" <> -100 OR "max_value" <> 100);

ALTER TABLE "instruments"
  ADD CONSTRAINT "instruments_reviewed_limits_check"
  CHECK (NOT "limits_reviewed" OR "min_value" < "max_value");

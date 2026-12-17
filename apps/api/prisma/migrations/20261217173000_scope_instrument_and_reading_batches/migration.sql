-- Keep the existing (organization_id, slug) unique index.
DROP INDEX "instruments_slug_key";
ALTER TABLE "instrument_data" ADD COLUMN "batch_id" UUID;
CREATE UNIQUE INDEX "instrument_data_instrument_id_batch_id_key"
ON "instrument_data" ("instrument_id", "batch_id");

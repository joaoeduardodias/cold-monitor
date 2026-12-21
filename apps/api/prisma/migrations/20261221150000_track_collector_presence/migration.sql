ALTER TABLE "collector_devices"
  ADD COLUMN "last_seen_at" TIMESTAMP(3),
  ADD COLUMN "offline_alerted_at" TIMESTAMP(3);

CREATE INDEX "collector_devices_is_active_offline_alerted_at_last_seen_at_idx"
  ON "collector_devices" ("is_active", "offline_alerted_at", "last_seen_at");

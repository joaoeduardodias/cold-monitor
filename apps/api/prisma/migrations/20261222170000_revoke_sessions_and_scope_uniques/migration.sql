-- Tokens issued before this migration count as version 0 and stay valid.
ALTER TABLE "users" ADD COLUMN "session_version" INTEGER NOT NULL DEFAULT 0;

-- These global constraints let one organization block another from inviting an
-- address or naming a pair. Invites keep the unique (email, organization_id).
DROP INDEX "invites_email_key";
DROP INDEX "union_instruments_name_key";

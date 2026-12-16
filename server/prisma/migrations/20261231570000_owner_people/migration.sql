-- The owner area's People (src/owner/people*): a reader suspended until a
-- day, with the reason they're told; one being deleted, kept 30 days so it
-- can still be undone; and the owner's private notes on them.
ALTER TABLE "users" ADD COLUMN "suspended_until" TIMESTAMPTZ(6);
ALTER TABLE "users" ADD COLUMN "suspended_reason" VARCHAR(500);
ALTER TABLE "users" ADD COLUMN "deleting_at" TIMESTAMPTZ(6);
ALTER TABLE "users" ADD COLUMN "owner_note" TEXT;

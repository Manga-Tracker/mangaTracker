-- when the phone app was last opened signed in to an account, so emails
-- don't ask someone who has it to download it (digest/hasApp.ts)
ALTER TABLE "users" ADD COLUMN "app_seen_at" TIMESTAMPTZ(6);

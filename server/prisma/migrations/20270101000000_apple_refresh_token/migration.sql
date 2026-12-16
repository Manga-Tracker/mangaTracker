-- Apple's refresh token for a Sign in with Apple account, and the app it
-- was made for: revoked with Apple when the account is deleted
ALTER TABLE "users" ADD COLUMN "apple_refresh_token" TEXT;
ALTER TABLE "users" ADD COLUMN "apple_client_id" VARCHAR(100);

-- The Collector tier bought through Google Play (src/plan/googlePurchases.ts):
-- the subscription's purchase token, which Google's notifications carry; the
-- product it is (collector.yearly or collector.monthly); and when Google was
-- last asked about it, so a plan near its end is checked at most once an hour
ALTER TABLE "users"
  ADD COLUMN "google_purchase_token" VARCHAR(512),
  ADD COLUMN "google_product" VARCHAR(64),
  ADD COLUMN "google_checked_at" TIMESTAMPTZ(6);
CREATE UNIQUE INDEX "users_google_purchase_token_key" ON "users"("google_purchase_token");

-- When the App Store's own payment for Premium ends, kept apart from
-- plan_until (which either store may set), so ending Google's part never
-- leaves time Apple isn't paying for (src/plan/googlePurchases.ts)
ALTER TABLE "users" ADD COLUMN "apple_until" TIMESTAMPTZ(6);
UPDATE "users" SET "apple_until" = "plan_until"
  WHERE "apple_subscription" IS NOT NULL;

-- Google Play purchases refunded: never taken again (a refund that doesn't
-- revoke access can still read as active until it would have ended)
CREATE TABLE "google_refunds" (
  "token" VARCHAR(512) PRIMARY KEY,
  "at" TIMESTAMPTZ(6) NOT NULL DEFAULT now()
);

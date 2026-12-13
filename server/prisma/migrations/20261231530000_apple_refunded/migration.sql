-- the day Apple refunded the subscription: a copy of a purchase made before
-- it, sent again, no longer brings Premium back (src/plan/applePurchases.ts)
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "apple_refunded_at" TIMESTAMPTZ(6);

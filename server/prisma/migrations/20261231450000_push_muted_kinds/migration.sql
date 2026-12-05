-- kinds muted in Android's settings on a phone (its notification channels)
ALTER TABLE "push_subscriptions" ADD COLUMN "muted_releases" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "push_subscriptions" ADD COLUMN "muted_prices" BOOLEAN NOT NULL DEFAULT false;

-- whether a phone's app has the "Price drops" channel (push/expoPush.ts);
-- older builds only know "releases"
ALTER TABLE "push_subscriptions" ADD COLUMN "price_channel" BOOLEAN NOT NULL DEFAULT false;

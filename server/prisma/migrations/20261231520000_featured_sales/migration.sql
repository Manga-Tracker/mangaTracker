-- the sales the owner puts first in All Deals' sales box (two show; the
-- rest wait behind See more). None picked: the two ending soonest
ALTER TABLE "store_sales" ADD COLUMN "featured" BOOLEAN NOT NULL DEFAULT false;

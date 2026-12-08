-- "Sales right now": the stores' sales, kept by the site's owner on
-- /sales/manage instead of by hand in collector/deals.ts
CREATE TABLE "store_sales" (
    "id" SERIAL NOT NULL,
    "store" VARCHAR(60) NOT NULL,
    "text" VARCHAR(120) NOT NULL,
    "code" VARCHAR(40),
    "url" TEXT NOT NULL,
    -- the last day it runs; none: until it's turned off
    "ends_on" DATE,
    "shown" BOOLEAN NOT NULL DEFAULT true,
    -- the price pages it's on (home, series, volume), and where on them:
    -- top, under (the prices), margin, bottom, or note (a phone's bottom note)
    "pages" TEXT[] NOT NULL DEFAULT ARRAY['home', 'series', 'volume']::TEXT[],
    "spot" VARCHAR(10) NOT NULL DEFAULT 'top',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "store_sales_pkey" PRIMARY KEY ("id")
);

-- the first one: Books-A-Million through CJ (its link already ours)
INSERT INTO "store_sales" ("store", "text", "url", "ends_on")
VALUES (
    'Books-A-Million',
    '25% off all manga',
    'https://www.dpbolvw.net/click-101919606-17213117',
    '2026-12-31'
);

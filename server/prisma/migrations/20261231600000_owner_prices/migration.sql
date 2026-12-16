-- The owner's word on prices (owner area, Prices): never written by the
-- price checks, so a check can't undo it (src/owner/ownerPrices.ts)

-- a price the owner adds for a volume: shown as any store's until `until`
CREATE TABLE "owner_prices" (
  "id" SERIAL PRIMARY KEY,
  "isbn13" CHAR(13) NOT NULL,
  "country" VARCHAR(2) NOT NULL DEFAULT 'us',
  "store" VARCHAR(60) NOT NULL,
  "condition" VARCHAR(10) NOT NULL DEFAULT 'new',
  "price_cents" INTEGER NOT NULL,
  "url" VARCHAR(500) NOT NULL,
  "until" TIMESTAMPTZ(6) NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  "created_by" VARCHAR(40)
);
CREATE INDEX "owner_prices_isbn" ON "owner_prices" ("isbn13", "country");

-- a store's price for a volume the owner hid (a wrong one the checks keep
-- finding), by the store's name as pages show it
CREATE TABLE "owner_price_hides" (
  "isbn13" CHAR(13) NOT NULL,
  "country" VARCHAR(2) NOT NULL DEFAULT 'us',
  "store" VARCHAR(60) NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  "created_by" VARCHAR(40),
  PRIMARY KEY ("isbn13", "country", "store")
);

-- a volume kept off the deals page and the home page's deal rows
CREATE TABLE "owner_deal_hides" (
  "isbn13" CHAR(13) PRIMARY KEY,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  "created_by" VARCHAR(40)
);

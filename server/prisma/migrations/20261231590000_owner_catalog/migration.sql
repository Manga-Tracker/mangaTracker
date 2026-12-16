-- The owner's word on the catalog (owner area, Catalog). Read over what the
-- catalogs and background jobs find, never written by them, so a job can't
-- undo an owner's edit.

-- a series' facts, as the owner sets them: a null keeps the catalogs'.
-- Keyed as series_info is (its slug)
CREATE TABLE "owner_series" (
  "slug" VARCHAR(80) PRIMARY KEY,
  "description" TEXT,
  "status" VARCHAR(20),
  "volumes" INTEGER,
  "cover_url" VARCHAR(300),
  -- box sets found by the scans that the owner hid, by their link
  "hidden_set_urls" TEXT[] NOT NULL DEFAULT '{}',
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  "updated_by" VARCHAR(40)
);

-- a volume, as the owner has it: added to its series' list, put in another
-- book's place (the same number), corrected (title, day, cover) or hidden
CREATE TABLE "owner_volumes" (
  "isbn13" CHAR(13) PRIMARY KEY,
  "series_slug" VARCHAR(80) NOT NULL,
  "volume" DOUBLE PRECISION,
  "title" VARCHAR(300),
  "published" VARCHAR(10),
  "cover_url" VARCHAR(300),
  "hidden" BOOLEAN NOT NULL DEFAULT false,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  "updated_by" VARCHAR(40)
);
CREATE INDEX "owner_volumes_series" ON "owner_volumes" ("series_slug");

-- a box set the owner added to a series' page
CREATE TABLE "owner_box_sets" (
  "id" SERIAL PRIMARY KEY,
  "series_slug" VARCHAR(80) NOT NULL,
  "title" VARCHAR(200) NOT NULL,
  "store" VARCHAR(60) NOT NULL,
  "price_cents" INTEGER NOT NULL,
  "url" VARCHAR(500) NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  "created_by" VARCHAR(40)
);
CREATE INDEX "owner_box_sets_series" ON "owner_box_sets" ("series_slug");

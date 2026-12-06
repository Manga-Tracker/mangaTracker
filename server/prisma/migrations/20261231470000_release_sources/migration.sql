-- where a series' books are found beyond the catalogs (prices/releaseFill.ts)
CREATE TABLE "release_sources" (
    "series_key" VARCHAR(200) NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "prh_codes" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "ann_id" INTEGER,
    "blurb_holds" JSONB NOT NULL DEFAULT '{}',
    "checked_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "release_sources_pkey" PRIMARY KEY ("series_key")
);

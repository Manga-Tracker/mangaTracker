-- when ANN was last searched for a series (none found: searched again monthly)
ALTER TABLE "release_sources" ADD COLUMN "ann_searched_at" TIMESTAMPTZ(6);

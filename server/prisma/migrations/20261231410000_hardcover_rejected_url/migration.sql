-- The Hardcover picture the cover route turned down for an edition (gone,
-- or a photo rather than a cover: covers.ts forgetFallbackCover), so asking
-- Hardcover again later never saves the same one. Nothing else changes
ALTER TABLE "edition_covers" ADD COLUMN "hardcover_rejected_url" TEXT;

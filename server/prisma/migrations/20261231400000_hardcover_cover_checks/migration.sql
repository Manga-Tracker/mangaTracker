-- When Hardcover was asked for an edition's cover by its ISBN (covers.ts
-- fallbackCover), apart from Google's check: an edition Google had nothing
-- for is still asked of Hardcover once. Nothing else changes
ALTER TABLE "edition_covers" ADD COLUMN "hardcover_checked_at" TIMESTAMPTZ(6);

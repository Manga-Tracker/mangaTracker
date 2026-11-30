-- When each owned book was recorded, so a box set joins the year it was
-- added. The column comes first with no default, so every book already
-- there keeps NULL (nobody knows when it came) rather than today's date;
-- only books recorded from now on get the time
ALTER TABLE "owned_books" ADD COLUMN "created_at" TIMESTAMPTZ(6);
ALTER TABLE "owned_books" ALTER COLUMN "created_at" SET DEFAULT CURRENT_TIMESTAMP;

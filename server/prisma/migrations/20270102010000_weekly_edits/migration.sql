-- the owner's changes to one reader's next weekly email (digest/weeklyEdits.ts)
CREATE TABLE "weekly_edits" (
    "user_id" INTEGER NOT NULL,
    "note" VARCHAR(1000),
    "hidden" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "skip" BOOLEAN NOT NULL DEFAULT false,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "weekly_edits_pkey" PRIMARY KEY ("user_id")
);

ALTER TABLE "weekly_edits" ADD CONSTRAINT "weekly_edits_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

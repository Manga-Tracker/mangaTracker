-- a book's release day as one more source has it (prices/volumeDays.ts)
CREATE TABLE "volume_days" (
    "isbn13" CHAR(13) NOT NULL,
    "source" VARCHAR(20) NOT NULL,
    "published" VARCHAR(10),
    "asked_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "volume_days_pkey" PRIMARY KEY ("isbn13","source")
);

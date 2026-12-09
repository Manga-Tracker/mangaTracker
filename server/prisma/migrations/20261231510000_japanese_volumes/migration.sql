-- CreateTable
CREATE TABLE "japanese_volumes" (
    "native_name" VARCHAR(200) NOT NULL,
    "volume" INTEGER NOT NULL,
    "novel" BOOLEAN NOT NULL DEFAULT false,
    "isbn13" CHAR(13),
    "asked_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "japanese_volumes_pkey" PRIMARY KEY ("native_name","volume","novel")
);

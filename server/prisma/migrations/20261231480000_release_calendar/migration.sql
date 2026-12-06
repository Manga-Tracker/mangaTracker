-- A trusted book's cover address, from a source that says it has one
ALTER TABLE "trusted_books" ADD COLUMN "cover_url" VARCHAR(300);

-- PRH's manga publishers, and when each one's coming books were asked for
CREATE TABLE "prh_imprints" (
    "code" VARCHAR(10) NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "seen_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "asked_at" TIMESTAMPTZ(6),

    CONSTRAINT "prh_imprints_pkey" PRIMARY KEY ("code")
);

-- the two known from the start (more join as the release fill sees them)
INSERT INTO "prh_imprints" ("code", "name") VALUES
    ('KM', 'Kodansha Comics'),
    ('KN', 'Dark Horse Manga');

-- coming books of series not known yet
CREATE TABLE "unknown_releases" (
    "isbn13" CHAR(13) NOT NULL,
    "title" VARCHAR(300) NOT NULL,
    "imprint" VARCHAR(120) NOT NULL,
    "published" VARCHAR(10),
    "seen_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "unknown_releases_pkey" PRIMARY KEY ("isbn13")
);

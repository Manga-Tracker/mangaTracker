-- An email only counts once confirmed: when each address was saved, so one
-- left unconfirmed can be taken by another account after 48 hours
ALTER TABLE "users" ADD COLUMN "email_added_at" TIMESTAMPTZ(6);

-- The addresses saved before this were never asked to be confirmed, so they
-- count as confirmed. A weekly email that was on but waiting for its confirm
-- press never went out: switched off first, so confirming them now doesn't
-- start one nobody said yes to
UPDATE "users" SET "weekly_email" = false
WHERE "weekly_email" = true AND "email_confirmed" = false;

UPDATE "users" SET "email_confirmed" = true
WHERE "recovery_email" IS NOT NULL;

-- Chosen names are one account's each, in any mix of capitals. Names shared
-- before keep the oldest account's; the others get their id after them
-- ("Sam #42"), the name cut so the whole still fits in 40 characters
-- (34 letters leave room for a four-digit id; a longer id takes more)
UPDATE "users" AS u
SET "display_name" =
  rtrim(left(u."display_name", least(34, 38 - length(u."id"::text))))
  || ' #' || u."id"
FROM (
  SELECT "id",
         row_number() OVER (PARTITION BY lower("display_name") ORDER BY "id") AS n
  FROM "users"
  WHERE "display_name" IS NOT NULL
) AS d
WHERE u."id" = d."id" AND d.n > 1;

CREATE UNIQUE INDEX "users_display_name_lower_key" ON "users" (lower("display_name"));

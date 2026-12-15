-- One name for each reader: the username, shown to others and theirs to
-- change. Unique in any mix of capitals: sign-up already refuses "Sarah"
-- beside "sarah", and this holds it when two are saved at the same moment
CREATE UNIQUE INDEX "users_username_lower_key" ON "users" (lower("username"));

-- The ADMIN_USERNAME the site's owner had when they changed their username,
-- so they stay the owner under the new one (src/util/siteOwner.ts)
ALTER TABLE "users" ADD COLUMN "owner_as" VARCHAR(40);

-- "display_name" is no longer read or written. It's left in place, so going
-- back to the release before this one loses nobody's

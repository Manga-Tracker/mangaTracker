-- The owner area's foundation (src/owner/): who besides the owner may help
-- run the site, and a log of every change made from it.

-- "moderator" (reviews, reports, the catalog) or "viewer" (sees, changes
-- nothing). The owner is ADMIN_USERNAME, never a role
ALTER TABLE "users" ADD COLUMN "role" VARCHAR(12);

-- one line for each change made from the owner area: who made it, why,
-- and what was there before and after, so it can be looked into or undone.
-- Never updated but to mark it undone, never deleted
CREATE TABLE "owner_actions" (
    "id" BIGSERIAL NOT NULL,
    "at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actor_id" INTEGER,
    "actor_name" VARCHAR(40) NOT NULL,
    "action" VARCHAR(60) NOT NULL,
    "target_user_id" INTEGER,
    "target" VARCHAR(300),
    "reason" VARCHAR(500) NOT NULL,
    "before" JSONB,
    "after" JSONB,
    "undone_at" TIMESTAMPTZ(6),
    "undone_by" VARCHAR(40),
    CONSTRAINT "owner_actions_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "owner_actions_at" ON "owner_actions" ("at" DESC);
CREATE INDEX "owner_actions_target_user" ON "owner_actions" ("target_user_id", "at" DESC);

-- where a reader first came from (stats/cameFrom.ts)
ALTER TABLE "users" ADD COLUMN "came_from" JSONB;
ALTER TABLE "users" ADD COLUMN "came_from_at" TIMESTAMPTZ(6);

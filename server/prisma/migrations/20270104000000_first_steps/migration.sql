-- an account the owner leaves out of the stats: a tester's, a store
-- reviewer's (stats/siteUse.ts LEFT_OUT)
ALTER TABLE "users" ADD COLUMN "not_counted" BOOLEAN NOT NULL DEFAULT false;

-- how far a new reader got towards their first series (stats/firstSteps.ts):
-- each step once, the first time
CREATE TABLE "first_steps" (
    "user_id" INTEGER NOT NULL,
    "step" VARCHAR(12) NOT NULL,
    "at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "first_steps_pkey" PRIMARY KEY ("user_id", "step")
);
CREATE INDEX "first_steps_at_idx" ON "first_steps"("at");
ALTER TABLE "first_steps" ADD CONSTRAINT "first_steps_user_id_fkey"
  FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- For the owner's stats page (/owner/stats, src/stats/): the days each reader
-- opened the site or app signed in, and store links followed, counted by
-- day and store with nothing about who followed them. Days are Pacific
CREATE TABLE IF NOT EXISTS "user_visits" (
    "user_id" INTEGER NOT NULL,
    "day" DATE NOT NULL,

    CONSTRAINT "user_visits_pkey" PRIMARY KEY ("user_id", "day"),
    CONSTRAINT "user_visits_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "user_visits_day_idx" ON "user_visits"("day");

CREATE TABLE IF NOT EXISTS "store_clicks" (
    "day" DATE NOT NULL,
    "store" VARCHAR(40) NOT NULL,
    -- the link pays us
    "affiliate" BOOLEAN NOT NULL,
    "clicks" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "store_clicks_pkey" PRIMARY KEY ("day", "store", "affiliate")
);

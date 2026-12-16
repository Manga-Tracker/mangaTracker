-- Visits that came from an email or an alert, and the store links followed
-- in them, by day and source ("email", "push-drop"): never who, or which book
CREATE TABLE "message_visits" (
    "day" DATE NOT NULL,
    "via" VARCHAR(30) NOT NULL,
    "visits" INTEGER NOT NULL DEFAULT 0,
    "store_clicks" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "message_visits_pkey" PRIMARY KEY ("day","via")
);

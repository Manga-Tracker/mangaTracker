-- Privacy requests the owner receives (owner area, Privacy): a reader asks
-- for their data, for it to be deleted or corrected. Each kept with when
-- it's due (30 days), and what was done, as the record that it was
CREATE TABLE "privacy_requests" (
  "id" SERIAL PRIMARY KEY,
  "kind" VARCHAR(12) NOT NULL,
  -- the account it's about, when there is one (kept as null once erased)
  "user_id" INTEGER REFERENCES "users"("id") ON DELETE SET NULL,
  -- how they asked, and anything said: needed to answer them
  "contact" VARCHAR(200) NOT NULL,
  "details" VARCHAR(2000),
  "received_at" TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  "due_at" TIMESTAMPTZ(6) NOT NULL,
  "status" VARCHAR(10) NOT NULL DEFAULT 'open',
  "done_at" TIMESTAMPTZ(6),
  "done_by" VARCHAR(40),
  "outcome" VARCHAR(1000)
);
CREATE INDEX "privacy_requests_open" ON "privacy_requests" ("status", "due_at");

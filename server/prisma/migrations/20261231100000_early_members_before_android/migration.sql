-- Premium comes to Android: every account that exists when this runs, the
-- closed testers among them, becomes an early member, Premium for good, as
-- every account did when Premium began (20261217000000_collector_plan).
-- That includes a Collector whose paid time has already run out. Anyone
-- still paid up is left alone, so their plan and its renewal stay as the
-- store keeps them
UPDATE "users" SET "plan" = 'early'
WHERE "plan" = 'free'
   OR ("plan" = 'collector' AND "plan_until" IS NOT NULL AND "plan_until" <= now());

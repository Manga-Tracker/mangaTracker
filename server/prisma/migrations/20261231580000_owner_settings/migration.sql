-- The owner area's Settings and Operations (src/owner/siteSettings.ts,
-- operationsRouter.ts): switches and limits changed without a deploy, and
-- old addresses sent on to new ones.
CREATE TABLE "site_settings" (
    "key" VARCHAR(60) NOT NULL,
    "value" TEXT NOT NULL,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_by" VARCHAR(40) NOT NULL,
    CONSTRAINT "site_settings_pkey" PRIMARY KEY ("key")
);

CREATE TABLE "site_redirects" (
    "from_path" VARCHAR(300) NOT NULL,
    "to_path" VARCHAR(500) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "site_redirects_pkey" PRIMARY KEY ("from_path")
);

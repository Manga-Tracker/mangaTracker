-- CreateTable
CREATE TABLE "app_attest_keys" (
    "key_id" VARCHAR(100) NOT NULL,
    "public_key" TEXT NOT NULL,
    "sign_count" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "used_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "app_attest_keys_pkey" PRIMARY KEY ("key_id")
);

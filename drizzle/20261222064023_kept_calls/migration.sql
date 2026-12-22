CREATE TABLE "kept_calls" (
	"caller" bytea,
	"key" text,
	"fingerprint" bytea NOT NULL,
	"holder" uuid NOT NULL,
	"answer" bytea,
	"begun_at" timestamptz NOT NULL,
	CONSTRAINT "kept_calls_pkey" PRIMARY KEY("caller","key")
);
--> statement-breakpoint
CREATE INDEX "kept_calls_begun_at_index" ON "kept_calls" ("begun_at");
CREATE TABLE "identity_provider_days" (
	"provider_id" uuid,
	"day" date,
	"worked" integer NOT NULL,
	"worked_at" timestamptz,
	"failed" integer NOT NULL,
	"failed_at" timestamptz,
	"trouble" text,
	CONSTRAINT "identity_provider_days_pkey" PRIMARY KEY("provider_id","day")
);
--> statement-breakpoint
ALTER TABLE "identity_provider_days" ADD CONSTRAINT "identity_provider_days_provider_id_identity_providers_id_fkey" FOREIGN KEY ("provider_id") REFERENCES "identity_providers"("id") ON DELETE CASCADE;
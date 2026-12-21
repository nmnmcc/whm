CREATE TYPE "certificate_state" AS ENUM('valid', 'expiring', 'invalid', 'missing');--> statement-breakpoint
CREATE TYPE "leading" AS ENUM('here', 'elsewhere', 'nowhere', 'unknown');--> statement-breakpoint
CREATE TABLE "hosted_looks" (
	"service_id" uuid PRIMARY KEY,
	"domain" text NOT NULL,
	"checked_at" timestamptz NOT NULL,
	"addresses" jsonb NOT NULL,
	"leading" "leading" NOT NULL,
	"certificate" jsonb NOT NULL,
	"certificate_state" "certificate_state" NOT NULL
);
--> statement-breakpoint
ALTER TABLE "hosted_looks" ADD CONSTRAINT "hosted_looks_service_id_services_id_fkey" FOREIGN KEY ("service_id") REFERENCES "services"("id") ON DELETE CASCADE;
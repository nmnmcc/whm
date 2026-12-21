ALTER TABLE "activities" ADD COLUMN "program" text;--> statement-breakpoint
ALTER TABLE "api_keys" ADD COLUMN "permissions" jsonb DEFAULT '["all"]' NOT NULL;--> statement-breakpoint
ALTER TABLE "activities" ADD CONSTRAINT "activities_program" CHECK ("program" is null or "actor" = 'admin');--> statement-breakpoint
ALTER TABLE "api_keys" ALTER COLUMN "permissions" DROP DEFAULT;

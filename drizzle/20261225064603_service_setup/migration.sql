ALTER TABLE "services" ADD COLUMN "setup" "setup";--> statement-breakpoint
ALTER TABLE "services" ADD COLUMN "is_welcomed" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "services" ADD COLUMN "package_name" text;--> statement-breakpoint
ALTER TABLE "services" ADD COLUMN "language" text;
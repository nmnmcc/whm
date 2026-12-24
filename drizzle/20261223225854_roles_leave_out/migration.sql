ALTER TABLE "roles" ADD COLUMN "leaves_out" jsonb DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE "roles" DROP COLUMN "overview";--> statement-breakpoint
ALTER TABLE "admins" DROP COLUMN "overview";
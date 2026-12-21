ALTER TABLE "backup_plan" ADD COLUMN "saved_at" timestamptz DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "backup_plan" ADD COLUMN "made_at" timestamptz;
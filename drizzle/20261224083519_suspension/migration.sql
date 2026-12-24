ALTER TYPE "daily_task" ADD VALUE 'resume' BEFORE 'suspend';--> statement-breakpoint
ALTER TABLE "services" ADD COLUMN "suspension_remark" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "services" ADD COLUMN "resumes_on" date;--> statement-breakpoint
ALTER TABLE "services" ADD COLUMN "billing_paused_on" date;--> statement-breakpoint
UPDATE "services" SET "suspension" = NULL, "suspended_on" = NULL WHERE "status" <> 'suspended';--> statement-breakpoint
ALTER TABLE "services" ADD CONSTRAINT "services_suspension" CHECK ("status" = 'suspended' or (num_nonnulls("suspension", "suspended_on", "resumes_on", "billing_paused_on") = 0
        and "suspension_remark" = ''));
ALTER TABLE "tlds" DROP CONSTRAINT "tlds_late_days";--> statement-breakpoint
ALTER TABLE "tlds" ADD COLUMN "renew_days_before" integer;--> statement-breakpoint
ALTER TABLE "tlds" ADD CONSTRAINT "tlds_days" CHECK (least("grace_days", "redemption_days", "renew_days_before") >= 0);
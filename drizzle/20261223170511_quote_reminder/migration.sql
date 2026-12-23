ALTER TYPE "daily_task" ADD VALUE 'remind_quote' BEFORE 'late_fee';--> statement-breakpoint
ALTER TABLE "quotes" ADD COLUMN "reminded_of" date;
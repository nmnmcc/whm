CREATE TYPE "credit_cause" AS ENUM('compensation', 'goodwill', 'promotion', 'correction');--> statement-breakpoint
ALTER TABLE "credit_entries" ADD COLUMN "cause" "credit_cause";--> statement-breakpoint
ALTER TABLE "credit_entries" ADD CONSTRAINT "credit_entries_cause" CHECK ("cause" is null or "reason" ->> '_tag' = 'Adjusted');
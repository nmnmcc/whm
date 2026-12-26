ALTER TYPE "daily_task" ADD VALUE 'statement' BEFORE 'figures';--> statement-breakpoint
ALTER TABLE "customers" ADD COLUMN "statement_every" text;--> statement-breakpoint
ALTER TABLE "customers" ADD COLUMN "statement_until" date;--> statement-breakpoint
ALTER TABLE "customers" ADD CONSTRAINT "customers_statement" CHECK (("statement_every" is null) = ("statement_until" is null));
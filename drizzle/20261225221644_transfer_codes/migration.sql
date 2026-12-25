ALTER TABLE "domains" ADD COLUMN "code_asked_at" timestamptz;--> statement-breakpoint
ALTER TABLE "domains" ADD COLUMN "transfer_failure" text;
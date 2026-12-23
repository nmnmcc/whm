ALTER TABLE "email_logs" ADD COLUMN "returned" text;--> statement-breakpoint
CREATE INDEX "email_logs_recipient_index" ON "email_logs" ("recipient") WHERE "returned" is not null;--> statement-breakpoint
ALTER TABLE "email_logs" ADD CONSTRAINT "email_logs_returned" CHECK ("returned" is null or "sent_at" is not null);
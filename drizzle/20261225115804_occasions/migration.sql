-- What wsctl failed at before does not say with what version, or with what browser somebody came.
DELETE FROM "mistakes";--> statement-breakpoint
ALTER TABLE "mistakes" ADD COLUMN "customer_id" uuid;--> statement-breakpoint
ALTER TABLE "mistakes" ADD COLUMN "device" jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "mistakes" ADD COLUMN "version" text NOT NULL;--> statement-breakpoint
ALTER TABLE "mistakes" ADD COLUMN "occasion" uuid;--> statement-breakpoint
ALTER TABLE "module_logs" ADD COLUMN "occasion" uuid;--> statement-breakpoint
ALTER TABLE "activities" ADD COLUMN "occasion" uuid;--> statement-breakpoint
ALTER TABLE "email_logs" ADD COLUMN "content" jsonb;--> statement-breakpoint
ALTER TABLE "email_logs" ADD COLUMN "occasion" uuid;--> statement-breakpoint
ALTER TABLE "incoming_mails" ADD COLUMN "occasion" uuid;--> statement-breakpoint
ALTER TABLE "failures" ADD COLUMN "occasion" uuid;--> statement-breakpoint
CREATE INDEX "mistakes_occasion_index" ON "mistakes" ("occasion");--> statement-breakpoint
CREATE INDEX "mistakes_customer_id_index" ON "mistakes" ("customer_id");--> statement-breakpoint
CREATE INDEX "module_logs_occasion_index" ON "module_logs" ("occasion");--> statement-breakpoint
CREATE INDEX "activities_occasion_index" ON "activities" ("occasion");--> statement-breakpoint
CREATE INDEX "email_logs_occasion_index" ON "email_logs" ("occasion");--> statement-breakpoint
CREATE INDEX "email_logs_searchable" ON "email_logs" USING gin (folded(coalesce("subject", '') || ' ' || coalesce("recipient", '')) gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "incoming_mails_occasion_index" ON "incoming_mails" ("occasion");--> statement-breakpoint
CREATE INDEX "incoming_mails_searchable" ON "incoming_mails" USING gin (folded(coalesce("subject", '') || ' ' || coalesce("sender", '') || ' ' || coalesce("sender_name", '') || ' ' || coalesce("recipient", '')) gin_trgm_ops);--> statement-breakpoint
ALTER TABLE "mistakes" ADD CONSTRAINT "mistakes_customer_id_customers_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE CASCADE;
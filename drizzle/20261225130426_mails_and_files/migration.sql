ALTER TABLE "email_logs" ADD COLUMN "matter" jsonb;--> statement-breakpoint
ALTER TABLE "customer_files" ADD COLUMN "is_sent" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "customer_files" ADD COLUMN "contact_id" uuid;--> statement-breakpoint
ALTER TABLE "customer_files" ADD COLUMN "service_id" uuid;--> statement-breakpoint
ALTER TABLE "customer_files" ADD COLUMN "answers_id" uuid;--> statement-breakpoint
ALTER TABLE "customer_files" ADD COLUMN "standing" text;--> statement-breakpoint
UPDATE "customer_files" SET "standing" = CASE WHEN "shared" THEN 'shared' ELSE 'internal' END;--> statement-breakpoint
ALTER TABLE "customer_files" ALTER COLUMN "standing" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "customer_files" ADD COLUMN "sign_by" date;--> statement-breakpoint
ALTER TABLE "customer_files" DROP COLUMN "shared";--> statement-breakpoint
CREATE INDEX "customer_files_contact_id_index" ON "customer_files" ("contact_id");--> statement-breakpoint
CREATE INDEX "customer_files_service_id_index" ON "customer_files" ("service_id");--> statement-breakpoint
CREATE INDEX "customer_files_answers_id_index" ON "customer_files" ("answers_id");--> statement-breakpoint
ALTER TABLE "customer_files" ADD CONSTRAINT "customer_files_contact_id_contacts_id_fkey" FOREIGN KEY ("contact_id") REFERENCES "contacts"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "customer_files" ADD CONSTRAINT "customer_files_service_id_services_id_fkey" FOREIGN KEY ("service_id") REFERENCES "services"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "customer_files" ADD CONSTRAINT "customer_files_answers_id_customer_files_id_fkey" FOREIGN KEY ("answers_id") REFERENCES "customer_files"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "customer_files" ADD CONSTRAINT "customer_files_signature" CHECK ("sign_by" is null or "standing" = 'to_sign');--> statement-breakpoint
ALTER TABLE "customer_files" ADD CONSTRAINT "customer_files_sender" CHECK ("is_sent" or num_nonnulls("contact_id", "answers_id") = 0);
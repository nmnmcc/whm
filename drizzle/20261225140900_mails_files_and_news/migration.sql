ALTER TABLE "customers" ADD COLUMN "news_on" date;--> statement-breakpoint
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
ALTER TABLE "customers" DROP CONSTRAINT "customers_erased";--> statement-breakpoint
ALTER TABLE "customers" ALTER COLUMN "marketing" SET DATA TYPE text USING CASE WHEN "marketing" THEN 'all' ELSE 'none' END;--> statement-breakpoint
ALTER TABLE "customers" ALTER COLUMN "marketing" SET DEFAULT 'none';--> statement-breakpoint
ALTER TABLE "follow_up_mails" ALTER COLUMN "sent_at" DROP NOT NULL;--> statement-breakpoint
CREATE INDEX "customer_files_contact_id_index" ON "customer_files" ("contact_id");--> statement-breakpoint
CREATE INDEX "customer_files_service_id_index" ON "customer_files" ("service_id");--> statement-breakpoint
CREATE INDEX "customer_files_answers_id_index" ON "customer_files" ("answers_id");--> statement-breakpoint
ALTER TABLE "customer_files" ADD CONSTRAINT "customer_files_contact_id_contacts_id_fkey" FOREIGN KEY ("contact_id") REFERENCES "contacts"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "customer_files" ADD CONSTRAINT "customer_files_service_id_services_id_fkey" FOREIGN KEY ("service_id") REFERENCES "services"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "customer_files" ADD CONSTRAINT "customer_files_answers_id_customer_files_id_fkey" FOREIGN KEY ("answers_id") REFERENCES "customer_files"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "customer_files" ADD CONSTRAINT "customer_files_signature" CHECK ("sign_by" is null or "standing" = 'to_sign');--> statement-breakpoint
ALTER TABLE "customer_files" ADD CONSTRAINT "customer_files_sender" CHECK ("is_sent" or num_nonnulls("contact_id", "answers_id") = 0);--> statement-breakpoint
ALTER TABLE "customers" ADD CONSTRAINT "customers_erased" CHECK (("status" = 'erased') = ("owner_id" is null) and ("status" = 'erased') = ("email" is null)
        and ("status" = 'erased') = ("name" = '')
        and ("status" <> 'erased' or "company" = '' and "address" is null
          and "phone" is null and "tax_id" = '' and "confirmed_tax_id" is null and "time_zone" is null
          and "payer_id" is null and "gateway" is null and "marketing" = 'none' and "news_on" is null and "last_login_at" is null
          and "receiving" ->> 'leitwegId' is null and "receiving" ->> 'reference' = ''
          and "receiving" ->> 'peppolId' is null));
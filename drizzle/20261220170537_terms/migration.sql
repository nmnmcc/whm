ALTER TYPE "service_status" ADD VALUE 'completed' BEFORE 'suspended';--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "periods" integer;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "term_days" integer;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "farewell_template_id" uuid;--> statement-breakpoint
ALTER TABLE "domains" ADD COLUMN "gateway" text;--> statement-breakpoint
ALTER TABLE "services" ADD COLUMN "completes_on" date;--> statement-breakpoint
ALTER TABLE "services" ADD COLUMN "ends_on" date;--> statement-breakpoint
ALTER TABLE "services" ADD COLUMN "spare_until" date;--> statement-breakpoint
ALTER TABLE "services" ADD COLUMN "subscription" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "services" ADD COLUMN "gateway" text;--> statement-breakpoint
CREATE INDEX "services_ends_on" ON "services" ("ends_on");--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_farewell_template_id_welcome_templates_id_fkey" FOREIGN KEY ("farewell_template_id") REFERENCES "welcome_templates"("id");--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_periods" CHECK ("periods" is null or ("periods" >= 1 and "pay_type" = 'recurring'));--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_term_days" CHECK ("term_days" >= 1);--> statement-breakpoint
ALTER TABLE "services" ADD CONSTRAINT "services_completes_on" CHECK ("completes_on" is null or "next_due" is not null);
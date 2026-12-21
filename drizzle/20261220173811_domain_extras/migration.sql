CREATE TYPE "domain_extra" AS ENUM('idProtection', 'records', 'forwards');--> statement-breakpoint
CREATE TYPE "extra_status" AS ENUM('pending', 'active', 'ended');--> statement-breakpoint
ALTER TYPE "domain_status" ADD VALUE 'redemption' BEFORE 'expired';--> statement-breakpoint
ALTER TYPE "invoice_item_kind" ADD VALUE 'domain_late' BEFORE 'upgrade';--> statement-breakpoint
ALTER TYPE "invoice_item_kind" ADD VALUE 'domain_extra' BEFORE 'upgrade';--> statement-breakpoint
CREATE TABLE "tld_fees" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"tld" text NOT NULL,
	"currency" text NOT NULL,
	"group_id" uuid,
	"id_protection" bigint,
	"records" bigint,
	"forwards" bigint,
	"grace" bigint,
	"redemption" bigint,
	CONSTRAINT "tld_fees_tld_currency_group_id_unique" UNIQUE NULLS NOT DISTINCT("tld","currency","group_id"),
	CONSTRAINT "tld_fees_not_negative" CHECK (least("id_protection", "records", "forwards", "grace", "redemption") >= 0)
);
--> statement-breakpoint
CREATE TABLE "domain_extras" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"domain_id" uuid NOT NULL,
	"extra" "domain_extra" NOT NULL,
	"status" "extra_status" DEFAULT 'pending'::"extra_status" NOT NULL,
	"recurring_amount" bigint NOT NULL,
	"ends_on" date,
	"created_at" timestamptz DEFAULT now() NOT NULL,
	CONSTRAINT "domain_extras_amount" CHECK ("recurring_amount" >= 0)
);
--> statement-breakpoint
ALTER TABLE "tlds" DROP CONSTRAINT "tlds_grace_days";--> statement-breakpoint
ALTER TABLE "tlds" ADD COLUMN "redemption_days" integer;--> statement-breakpoint
ALTER TABLE "invoice_items" ADD COLUMN "domain_extra_id" uuid;--> statement-breakpoint
ALTER TABLE "tlds" DROP COLUMN "id_protection";--> statement-breakpoint
ALTER TABLE "domains" DROP COLUMN "id_protection";--> statement-breakpoint
ALTER TABLE "domains" ALTER COLUMN "extension" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "tlds" ALTER COLUMN "grace_days" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "tlds" ALTER COLUMN "grace_days" DROP NOT NULL;--> statement-breakpoint
DROP INDEX "domains_name_taken";--> statement-breakpoint
CREATE UNIQUE INDEX "domains_name_taken" ON "domains" ("name") WHERE "status" not in ('expired', 'cancelled', 'transferred_away', 'fraud');--> statement-breakpoint
DROP INDEX "domains_next_invoice";--> statement-breakpoint
CREATE INDEX "domains_next_invoice" ON "domains" ("next_invoice") WHERE "status" not in ('pending', 'pending_transfer', 'expired', 'cancelled', 'transferred_away', 'fraud');--> statement-breakpoint
CREATE INDEX "tld_fees_group_id_index" ON "tld_fees" ("group_id");--> statement-breakpoint
CREATE INDEX "domain_extras_domain_id_index" ON "domain_extras" ("domain_id");--> statement-breakpoint
CREATE UNIQUE INDEX "domain_extras_once" ON "domain_extras" ("domain_id","extra") WHERE "status" in ('pending', 'active');--> statement-breakpoint
CREATE INDEX "domain_extras_end" ON "domain_extras" ("ends_on") WHERE "status" = 'active';--> statement-breakpoint
CREATE INDEX "invoice_items_domain_extra_id_index" ON "invoice_items" ("domain_extra_id");--> statement-breakpoint
ALTER TABLE "tld_fees" ADD CONSTRAINT "tld_fees_tld_tlds_tld_fkey" FOREIGN KEY ("tld") REFERENCES "tlds"("tld") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "tld_fees" ADD CONSTRAINT "tld_fees_currency_currencies_code_fkey" FOREIGN KEY ("currency") REFERENCES "currencies"("code");--> statement-breakpoint
ALTER TABLE "tld_fees" ADD CONSTRAINT "tld_fees_group_id_customer_groups_id_fkey" FOREIGN KEY ("group_id") REFERENCES "customer_groups"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "domain_extras" ADD CONSTRAINT "domain_extras_domain_id_domains_id_fkey" FOREIGN KEY ("domain_id") REFERENCES "domains"("id");--> statement-breakpoint
ALTER TABLE "invoice_items" ADD CONSTRAINT "invoice_items_domain_extra_id_domain_extras_id_fkey" FOREIGN KEY ("domain_extra_id") REFERENCES "domain_extras"("id");--> statement-breakpoint
ALTER TABLE "tlds" ADD CONSTRAINT "tlds_late_days" CHECK (least("grace_days", "redemption_days") >= 0);--> statement-breakpoint
ALTER TABLE "invoice_items" ADD CONSTRAINT "invoice_items_domain_extra" CHECK (("domain_extra_id" is not null) = ("kind"::text = 'domain_extra'));--> statement-breakpoint
ALTER TABLE "invoice_items" DROP CONSTRAINT "invoice_items_domain", ADD CONSTRAINT "invoice_items_domain" CHECK (("domain_id" is not null) = ("kind"::text in ('domain_register', 'domain_transfer', 'domain_renew', 'domain_late')));
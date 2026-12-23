CREATE TYPE "metric" AS ENUM('disk', 'traffic');--> statement-breakpoint
ALTER TYPE "invoice_item_kind" ADD VALUE 'usage' BEFORE 'late_fee';--> statement-breakpoint
ALTER TYPE "daily_task" ADD VALUE 'meter' BEFORE 'invoice';--> statement-breakpoint
CREATE TABLE "usage_prices" (
	"product_id" uuid,
	"metric" "metric",
	"from_quantity" bigint,
	"currency" text,
	"price" bigint NOT NULL,
	CONSTRAINT "usage_prices_pkey" PRIMARY KEY("product_id","metric","from_quantity","currency"),
	CONSTRAINT "usage_prices_not_negative" CHECK ("from_quantity" >= 0 and "price" >= 0)
);
--> statement-breakpoint
CREATE TABLE "usage_terms" (
	"product_id" uuid,
	"metric" "metric",
	"included" bigint NOT NULL,
	"scheme" text NOT NULL,
	"introduced_on" date NOT NULL,
	CONSTRAINT "usage_terms_pkey" PRIMARY KEY("product_id","metric"),
	CONSTRAINT "usage_terms_included" CHECK ("included" >= 0)
);
--> statement-breakpoint
CREATE TABLE "meters" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"service_id" uuid NOT NULL,
	"metric" "metric" NOT NULL,
	"product_id" uuid NOT NULL,
	"quantity" integer NOT NULL,
	"starts_on" date NOT NULL,
	"ends_on" date,
	"tariff" jsonb NOT NULL,
	"statement" jsonb,
	"amount" bigint,
	"warned" integer,
	CONSTRAINT "meters_closed" CHECK (num_nonnulls("ends_on", "statement", "amount") in (0, 3)),
	CONSTRAINT "meters_amount" CHECK ("amount" >= 0),
	CONSTRAINT "meters_month" CHECK ("ends_on" > "starts_on" and "ends_on" <= date_trunc('month', "starts_on"::timestamp) + interval '1 month')
);
--> statement-breakpoint
CREATE TABLE "unread_services" (
	"service_id" uuid PRIMARY KEY,
	"since" timestamptz NOT NULL,
	"trouble" jsonb NOT NULL
);
--> statement-breakpoint
ALTER TABLE "usage_days" DROP CONSTRAINT "usage_days_sizes";--> statement-breakpoint
ALTER TABLE "invoice_items" ADD COLUMN "meter_id" uuid;--> statement-breakpoint
ALTER TABLE "services" ADD COLUMN "usage_limit" jsonb;--> statement-breakpoint
ALTER TABLE "services" ADD COLUMN "limit_reached_on" date;--> statement-breakpoint
ALTER TABLE "usage_days" ADD COLUMN "metric" "metric";--> statement-breakpoint
ALTER TABLE "usage_days" ADD COLUMN "amount" bigint NOT NULL;--> statement-breakpoint
ALTER TABLE "usage_days" ADD COLUMN "counter" bigint;--> statement-breakpoint
ALTER TABLE "usage_days" ADD COLUMN "quota" bigint;--> statement-breakpoint
ALTER TABLE "usage_days" DROP COLUMN "disk_megabytes";--> statement-breakpoint
ALTER TABLE "usage_days" DROP COLUMN "disk_limit";--> statement-breakpoint
ALTER TABLE "usage_days" DROP COLUMN "traffic_megabytes";--> statement-breakpoint
ALTER TABLE "usage_days" DROP COLUMN "traffic_limit";--> statement-breakpoint
ALTER TABLE "usage_days" DROP CONSTRAINT "usage_days_pkey";--> statement-breakpoint
ALTER TABLE "usage_days" ADD PRIMARY KEY ("service_id","metric","day");--> statement-breakpoint
CREATE UNIQUE INDEX "invoice_items_meter_once" ON "invoice_items" ("meter_id") WHERE "standing" <> 'withdrawn';--> statement-breakpoint
CREATE INDEX "meters_service_id_metric_starts_on_index" ON "meters" ("service_id","metric","starts_on");--> statement-breakpoint
CREATE UNIQUE INDEX "meters_one_running" ON "meters" ("service_id","metric") WHERE "ends_on" is null;--> statement-breakpoint
ALTER TABLE "usage_prices" ADD CONSTRAINT "usage_prices_currency_currencies_code_fkey" FOREIGN KEY ("currency") REFERENCES "currencies"("code");--> statement-breakpoint
ALTER TABLE "usage_prices" ADD CONSTRAINT "usage_prices_YDpRgbvoUbzu_fkey" FOREIGN KEY ("product_id","metric") REFERENCES "usage_terms"("product_id","metric") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "usage_terms" ADD CONSTRAINT "usage_terms_product_id_products_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "invoice_items" ADD CONSTRAINT "invoice_items_meter_id_meters_id_fkey" FOREIGN KEY ("meter_id") REFERENCES "meters"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "meters" ADD CONSTRAINT "meters_service_id_services_id_fkey" FOREIGN KEY ("service_id") REFERENCES "services"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "meters" ADD CONSTRAINT "meters_product_id_products_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id");--> statement-breakpoint
ALTER TABLE "unread_services" ADD CONSTRAINT "unread_services_service_id_services_id_fkey" FOREIGN KEY ("service_id") REFERENCES "services"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "invoice_items" ADD CONSTRAINT "invoice_items_meter" CHECK ("meter_id" is null or "kind"::text = 'usage');--> statement-breakpoint
ALTER TABLE "usage_days" ADD CONSTRAINT "usage_days_amounts" CHECK ("amount" >= 0 and coalesce("counter" >= 0, true));
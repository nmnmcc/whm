CREATE TYPE "field_owner" AS ENUM('customers', 'product', 'department');--> statement-breakpoint
CREATE TABLE "field_values" (
	"field_id" uuid NOT NULL,
	"of" "field_owner" NOT NULL,
	"customer_id" uuid,
	"service_id" uuid,
	"ticket_id" uuid,
	"value" jsonb,
	"secret" bytea,
	CONSTRAINT "field_values_once" UNIQUE NULLS NOT DISTINCT("field_id","customer_id","service_id","ticket_id"),
	CONSTRAINT "field_values_whose" CHECK (("of" = 'customers') = ("customer_id" is not null) and ("of" = 'product') = ("service_id" is not null) and ("of" = 'department') = ("ticket_id" is not null)),
	CONSTRAINT "field_values_one" CHECK (num_nonnulls("value", "secret") = 1)
);
--> statement-breakpoint
CREATE TABLE "fields" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"of" "field_owner" NOT NULL,
	"product_id" uuid,
	"department_id" uuid,
	"key" text NOT NULL,
	"name" jsonb NOT NULL,
	"description" jsonb DEFAULT '{}' NOT NULL,
	"shape" jsonb NOT NULL,
	"staff_only" boolean NOT NULL,
	"required" boolean NOT NULL,
	"asked" boolean NOT NULL,
	"on_invoice" boolean NOT NULL,
	"origin" boolean DEFAULT false NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "fields_key_taken" UNIQUE NULLS NOT DISTINCT("of","product_id","department_id","key"),
	CONSTRAINT "fields_owner" UNIQUE("id","of"),
	CONSTRAINT "fields_of" CHECK (("of" = 'product') = ("product_id" is not null) and ("of" = 'department') = ("department_id" is not null)),
	CONSTRAINT "fields_required_seen" CHECK (not ("required" and "staff_only")),
	CONSTRAINT "fields_origin" CHECK (not "origin" or "of" = 'customers'),
	CONSTRAINT "fields_on_invoice" CHECK (not "on_invoice" or "of" <> 'department')
);
--> statement-breakpoint
CREATE INDEX "field_values_customer_id_index" ON "field_values" ("customer_id");--> statement-breakpoint
CREATE INDEX "field_values_service_id_index" ON "field_values" ("service_id");--> statement-breakpoint
CREATE INDEX "field_values_ticket_id_index" ON "field_values" ("ticket_id");--> statement-breakpoint
CREATE UNIQUE INDEX "fields_one_origin" ON "fields" ("origin") WHERE "origin";--> statement-breakpoint
CREATE INDEX "fields_product_id_index" ON "fields" ("product_id");--> statement-breakpoint
CREATE INDEX "fields_department_id_index" ON "fields" ("department_id");--> statement-breakpoint
ALTER TABLE "field_values" ADD CONSTRAINT "field_values_customer_id_customers_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "field_values" ADD CONSTRAINT "field_values_service_id_services_id_fkey" FOREIGN KEY ("service_id") REFERENCES "services"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "field_values" ADD CONSTRAINT "field_values_ticket_id_tickets_id_fkey" FOREIGN KEY ("ticket_id") REFERENCES "tickets"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "field_values" ADD CONSTRAINT "field_values_field" FOREIGN KEY ("field_id","of") REFERENCES "fields"("id","of") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "fields" ADD CONSTRAINT "fields_product_id_products_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "fields" ADD CONSTRAINT "fields_department_id_departments_id_fkey" FOREIGN KEY ("department_id") REFERENCES "departments"("id") ON DELETE CASCADE;
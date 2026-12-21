CREATE TYPE "delivery_state" AS ENUM('waiting', 'transit', 'delivered', 'failed');--> statement-breakpoint
CREATE TABLE "deliveries" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"invoice_id" uuid NOT NULL,
	"correction_id" uuid,
	"state" "delivery_state" NOT NULL,
	"access_point" text,
	"reference" text,
	"due_at" timestamptz,
	CONSTRAINT "deliveries_invoice_id_correction_id_unique" UNIQUE NULLS NOT DISTINCT("invoice_id","correction_id"),
	CONSTRAINT "deliveries_reference" CHECK (("access_point" is null) = ("reference" is null)),
	CONSTRAINT "deliveries_handed_over" CHECK ("state" in ('waiting', 'failed') or "reference" is not null),
	CONSTRAINT "deliveries_due" CHECK (("state" = 'transit') = ("due_at" is not null))
);
--> statement-breakpoint
CREATE TABLE "delivery_steps" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"delivery_id" uuid NOT NULL,
	"state" "delivery_state" NOT NULL,
	"detail" text,
	"at" timestamptz NOT NULL
);
--> statement-breakpoint
CREATE INDEX "deliveries_due_at_index" ON "deliveries" ("due_at");--> statement-breakpoint
CREATE INDEX "delivery_steps_delivery_id_at_index" ON "delivery_steps" ("delivery_id","at");--> statement-breakpoint
ALTER TABLE "deliveries" ADD CONSTRAINT "deliveries_invoice_id_invoices_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "invoices"("id");--> statement-breakpoint
ALTER TABLE "deliveries" ADD CONSTRAINT "deliveries_correction_id_corrections_id_fkey" FOREIGN KEY ("correction_id") REFERENCES "corrections"("id");--> statement-breakpoint
ALTER TABLE "delivery_steps" ADD CONSTRAINT "delivery_steps_delivery_id_deliveries_id_fkey" FOREIGN KEY ("delivery_id") REFERENCES "deliveries"("id");
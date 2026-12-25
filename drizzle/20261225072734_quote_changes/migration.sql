CREATE TABLE "quote_changes" (
	"quote_id" uuid PRIMARY KEY,
	"service_id" uuid,
	"product_id" uuid NOT NULL,
	"cycle" "cycle" NOT NULL,
	"quantity" integer DEFAULT 1 NOT NULL,
	"previous_product_id" uuid NOT NULL,
	"previous_cycle" "cycle" NOT NULL,
	"previous_quantity" integer NOT NULL,
	"previous_choices" jsonb NOT NULL,
	"previous_amount" bigint NOT NULL,
	"choices" jsonb NOT NULL,
	"recurring_amount" bigint NOT NULL,
	"previous_due" date
);
--> statement-breakpoint
ALTER TABLE "quote_items" ADD COLUMN "is_change" boolean DEFAULT false NOT NULL;--> statement-breakpoint
CREATE INDEX "quote_changes_service_id_index" ON "quote_changes" ("service_id");--> statement-breakpoint
CREATE UNIQUE INDEX "quote_items_change" ON "quote_items" ("quote_id") WHERE "is_change";--> statement-breakpoint
ALTER TABLE "quote_changes" ADD CONSTRAINT "quote_changes_quote_id_quotes_id_fkey" FOREIGN KEY ("quote_id") REFERENCES "quotes"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "quote_changes" ADD CONSTRAINT "quote_changes_service_id_services_id_fkey" FOREIGN KEY ("service_id") REFERENCES "services"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "quote_changes" ADD CONSTRAINT "quote_changes_product_id_products_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id");--> statement-breakpoint
ALTER TABLE "quote_changes" ADD CONSTRAINT "quote_changes_previous_product_id_products_id_fkey" FOREIGN KEY ("previous_product_id") REFERENCES "products"("id");--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON quote_changes FOR EACH STATEMENT EXECUTE FUNCTION note_change();

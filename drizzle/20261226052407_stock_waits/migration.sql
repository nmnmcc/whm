CREATE TABLE "stock_waits" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"product_id" uuid NOT NULL,
	"customer_id" uuid,
	"email" text,
	"language" text,
	"quantity" integer NOT NULL,
	"choices" jsonb NOT NULL,
	"since" timestamptz NOT NULL,
	"kept_until" timestamptz,
	CONSTRAINT "stock_waits_product_id_customer_id_unique" UNIQUE("product_id","customer_id"),
	CONSTRAINT "stock_waits_product_id_email_unique" UNIQUE("product_id","email"),
	CONSTRAINT "stock_waits_whose" CHECK (num_nonnulls("customer_id", "email") = 1),
	CONSTRAINT "stock_waits_language" CHECK (("email" is null) = ("language" is null)),
	CONSTRAINT "stock_waits_email_lower" CHECK ("email" = lower("email")),
	CONSTRAINT "stock_waits_quantity" CHECK ("quantity" >= 1)
);
--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "arrives_on" date;--> statement-breakpoint
CREATE INDEX "stock_waits_customer_id_index" ON "stock_waits" ("customer_id");--> statement-breakpoint
CREATE INDEX "stock_waits_kept_until_index" ON "stock_waits" ("kept_until");--> statement-breakpoint
ALTER TABLE "stock_waits" ADD CONSTRAINT "stock_waits_product_id_products_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "stock_waits" ADD CONSTRAINT "stock_waits_customer_id_customers_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE CASCADE;--> statement-breakpoint
--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON "stock_waits" FOR EACH STATEMENT EXECUTE FUNCTION note_change();
--> statement-breakpoint
-- What is kept for whoever has waited for it is off the stock, until they order it or nobody waits any more.
CREATE FUNCTION keep_stock() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        UPDATE products SET stock = stock + OLD.quantity WHERE id = OLD.product_id;
    ELSE
        UPDATE products SET stock = stock - NEW.quantity WHERE id = NEW.product_id;
    END IF;
    RETURN NULL;
END $$;
--> statement-breakpoint
CREATE TRIGGER keep_stock AFTER UPDATE ON "stock_waits" FOR EACH ROW WHEN (OLD.kept_until IS NULL AND NEW.kept_until IS NOT NULL) EXECUTE FUNCTION keep_stock();
--> statement-breakpoint
CREATE TRIGGER release_stock AFTER DELETE ON "stock_waits" FOR EACH ROW WHEN (OLD.kept_until IS NOT NULL) EXECUTE FUNCTION keep_stock();

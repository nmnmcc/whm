CREATE TYPE "repriced_state" AS ENUM('planned', 'applied', 'dropped');--> statement-breakpoint
ALTER TYPE "daily_task" ADD VALUE 'price_change' BEFORE 'meter';--> statement-breakpoint
CREATE TABLE "price_changes" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"change" jsonb NOT NULL,
	"day" date NOT NULL,
	"monthly" jsonb NOT NULL,
	"notice_on" date,
	"reason" jsonb DEFAULT '{}' NOT NULL,
	"admin_id" uuid,
	"created_at" timestamptz NOT NULL,
	"noticed_at" timestamptz,
	"listed_at" timestamptz,
	"withdrawn_at" timestamptz,
	CONSTRAINT "price_changes_told" CHECK ("noticed_at" is null or "notice_on" is not null)
);
--> statement-breakpoint
CREATE TABLE "price_notices" (
	"change_id" uuid,
	"customer_id" uuid,
	"mail_id" uuid DEFAULT uuidv7() NOT NULL UNIQUE,
	CONSTRAINT "price_notices_pkey" PRIMARY KEY("change_id","customer_id")
);
--> statement-breakpoint
CREATE TABLE "repriced_items" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"change_id" uuid NOT NULL,
	"customer_id" uuid NOT NULL,
	"service_id" uuid,
	"domain_id" uuid,
	"now" bigint NOT NULL,
	"next" bigint NOT NULL,
	"months" integer NOT NULL,
	"first_on" date NOT NULL,
	"state" "repriced_state" DEFAULT 'planned'::"repriced_state" NOT NULL,
	CONSTRAINT "repriced_items_one" CHECK (num_nonnulls("service_id", "domain_id") = 1),
	CONSTRAINT "repriced_items_moved" CHECK ("now" <> "next" and "next" >= 0)
);
--> statement-breakpoint
CREATE INDEX "price_changes_admin_id_index" ON "price_changes" ("admin_id");--> statement-breakpoint
CREATE INDEX "price_notices_customer_id_index" ON "price_notices" ("customer_id");--> statement-breakpoint
CREATE INDEX "repriced_items_change_id_id_index" ON "repriced_items" ("change_id","id");--> statement-breakpoint
CREATE INDEX "repriced_items_customer_id_index" ON "repriced_items" ("customer_id");--> statement-breakpoint
CREATE UNIQUE INDEX "repriced_items_service" ON "repriced_items" ("service_id") WHERE "state" = 'planned';--> statement-breakpoint
CREATE UNIQUE INDEX "repriced_items_domain" ON "repriced_items" ("domain_id") WHERE "state" = 'planned';--> statement-breakpoint
CREATE INDEX "repriced_items_of_service" ON "repriced_items" ("service_id");--> statement-breakpoint
CREATE INDEX "repriced_items_of_domain" ON "repriced_items" ("domain_id");--> statement-breakpoint
ALTER TABLE "price_changes" ADD CONSTRAINT "price_changes_admin_id_admins_id_fkey" FOREIGN KEY ("admin_id") REFERENCES "admins"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "price_notices" ADD CONSTRAINT "price_notices_change_id_price_changes_id_fkey" FOREIGN KEY ("change_id") REFERENCES "price_changes"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "price_notices" ADD CONSTRAINT "price_notices_customer_id_customers_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "repriced_items" ADD CONSTRAINT "repriced_items_change_id_price_changes_id_fkey" FOREIGN KEY ("change_id") REFERENCES "price_changes"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "repriced_items" ADD CONSTRAINT "repriced_items_customer_id_customers_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "repriced_items" ADD CONSTRAINT "repriced_items_service_id_services_id_fkey" FOREIGN KEY ("service_id") REFERENCES "services"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "repriced_items" ADD CONSTRAINT "repriced_items_domain_id_domains_id_fkey" FOREIGN KEY ("domain_id") REFERENCES "domains"("id") ON DELETE CASCADE;--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON price_changes FOR EACH STATEMENT EXECUTE FUNCTION note_change();--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON price_notices FOR EACH STATEMENT EXECUTE FUNCTION note_change();--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON repriced_items FOR EACH STATEMENT EXECUTE FUNCTION note_change();--> statement-breakpoint
-- A new price that is planned for a service or domain is settled as soon as it costs that. If it costs something else, is
-- for another plan, customer or time, or has ended, what was planned was for something that is not there any more.
CREATE FUNCTION settle_price() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE repriced_items
  SET state = CASE WHEN NEW.recurring_amount = next THEN 'applied' ELSE 'dropped' END::repriced_state
  WHERE state = 'planned' AND (service_id = NEW.id OR domain_id = NEW.id);
  RETURN NULL;
END $$;--> statement-breakpoint
CREATE TRIGGER settle_price AFTER UPDATE ON services FOR EACH ROW
WHEN (
  (OLD.recurring_amount, OLD.cycle, OLD.product_id, OLD.quantity, OLD.customer_id)
    IS DISTINCT FROM (NEW.recurring_amount, NEW.cycle, NEW.product_id, NEW.quantity, NEW.customer_id)
  OR NEW.status NOT IN ('pending', 'active', 'suspended')
) EXECUTE FUNCTION settle_price();--> statement-breakpoint
CREATE TRIGGER settle_price AFTER UPDATE ON domains FOR EACH ROW
WHEN (
  (OLD.recurring_amount, OLD.years, OLD.customer_id)
    IS DISTINCT FROM (NEW.recurring_amount, NEW.years, NEW.customer_id)
  OR NEW.status IN ('expired', 'cancelled', 'transferred_away', 'fraud')
) EXECUTE FUNCTION settle_price();

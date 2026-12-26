CREATE TABLE "way_currencies" (
	"gateway" text,
	"currency" text,
	CONSTRAINT "way_currencies_pkey" PRIMARY KEY("gateway","currency")
);
--> statement-breakpoint
CREATE TABLE "way_groups" (
	"gateway" text,
	"group_id" uuid,
	CONSTRAINT "way_groups_pkey" PRIMARY KEY("gateway","group_id")
);
--> statement-breakpoint
ALTER TABLE "ways" ADD COLUMN "at_invoice" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "ways" ADD COLUMN "at_renewal" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "ways" ADD COLUMN "minimum" bigint;--> statement-breakpoint
ALTER TABLE "ways" ADD COLUMN "maximum" bigint;--> statement-breakpoint
ALTER TABLE "ways" ALTER COLUMN "position" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "way_currencies" ADD CONSTRAINT "way_currencies_gateway_ways_gateway_fkey" FOREIGN KEY ("gateway") REFERENCES "ways"("gateway") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "way_currencies" ADD CONSTRAINT "way_currencies_currency_currencies_code_fkey" FOREIGN KEY ("currency") REFERENCES "currencies"("code");--> statement-breakpoint
ALTER TABLE "way_groups" ADD CONSTRAINT "way_groups_gateway_ways_gateway_fkey" FOREIGN KEY ("gateway") REFERENCES "ways"("gateway") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "way_groups" ADD CONSTRAINT "way_groups_group_id_customer_groups_id_fkey" FOREIGN KEY ("group_id") REFERENCES "customer_groups"("id");--> statement-breakpoint
ALTER TABLE "ways" ADD CONSTRAINT "ways_range" CHECK ("minimum" > 0 and "maximum" >= coalesce("minimum", 1));--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON way_currencies
  FOR EACH STATEMENT EXECUTE FUNCTION note_change();--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON way_groups
  FOR EACH STATEMENT EXECUTE FUNCTION note_change();

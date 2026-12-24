ALTER TYPE "queue_kind" ADD VALUE 'Payout' BEFORE 'Todo';--> statement-breakpoint
CREATE TABLE "affiliate_visits" (
	"affiliate_id" uuid,
	"month" date,
	"visitors" bigint NOT NULL,
	CONSTRAINT "affiliate_visits_pkey" PRIMARY KEY("affiliate_id","month"),
	CONSTRAINT "affiliate_visits_month" CHECK (extract(day from "month") = 1 and "visitors" > 0)
);
--> statement-breakpoint
CREATE TABLE "payout_requests" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"customer_id" uuid NOT NULL,
	"source" text NOT NULL,
	"amount" bigint NOT NULL,
	"account" jsonb NOT NULL,
	"outcome" text,
	"closed_at" timestamptz,
	"note" text DEFAULT '' NOT NULL,
	"created_at" timestamptz DEFAULT now() NOT NULL,
	CONSTRAINT "payout_requests_amount" CHECK ("amount" > 0),
	CONSTRAINT "payout_requests_closed" CHECK (("outcome" is null) = ("closed_at" is null))
);
--> statement-breakpoint
ALTER TABLE "customers" ADD COLUMN "payout_account" jsonb;--> statement-breakpoint
ALTER TABLE "commissions" ADD COLUMN "rate" integer;--> statement-breakpoint
-- Nobody knows in which months they came before. So all of them count for the one in which the affiliate began.
INSERT INTO "affiliate_visits" ("affiliate_id", "month", "visitors")
SELECT "id", date_trunc('month', "created_at")::date, "visitors" FROM "affiliates" WHERE "visitors" > 0;--> statement-breakpoint
ALTER TABLE "affiliates" DROP COLUMN "visitors";--> statement-breakpoint
ALTER TABLE "affiliates" RENAME CONSTRAINT "affiliates_code_key" TO "affiliates_code_taken";--> statement-breakpoint
CREATE INDEX "payout_requests_customer_id_index" ON "payout_requests" ("customer_id");--> statement-breakpoint
CREATE INDEX "payout_requests_waiting" ON "payout_requests" ("id") WHERE "outcome" is null;--> statement-breakpoint
ALTER TABLE "affiliate_visits" ADD CONSTRAINT "affiliate_visits_affiliate_id_affiliates_id_fkey" FOREIGN KEY ("affiliate_id") REFERENCES "affiliates"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "payout_requests" ADD CONSTRAINT "payout_requests_customer_id_customers_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "commissions" DROP CONSTRAINT "commissions_price", ADD CONSTRAINT "commissions_price" CHECK ("price" > 0 and ("rate" is null or "price" is not null));--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON affiliate_visits
	FOR EACH STATEMENT EXECUTE FUNCTION note_change();--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON payout_requests
	FOR EACH STATEMENT EXECUTE FUNCTION note_change();

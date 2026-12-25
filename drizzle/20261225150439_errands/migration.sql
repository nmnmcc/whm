CREATE TABLE "errands" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"customer_id" uuid NOT NULL,
	"admin_id" uuid NOT NULL,
	"as_owner" boolean NOT NULL,
	"contact_id" uuid,
	"may_change" boolean NOT NULL,
	"reason" text NOT NULL,
	"ticket_id" uuid,
	"created_at" timestamptz NOT NULL,
	"seen_at" timestamptz NOT NULL,
	CONSTRAINT "errands_as" CHECK (not ("as_owner" and "contact_id" is not null)),
	CONSTRAINT "errands_reason" CHECK ("reason" <> '' or not "may_change")
);
--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON errands
FOR EACH STATEMENT EXECUTE FUNCTION note_change();
--> statement-breakpoint
-- Nobody knows for what staff are in an account now, so they begin anew.
DELETE FROM sessions WHERE admin_id IS NOT NULL AND customer_id IS NOT NULL;
--> statement-breakpoint
ALTER TABLE "sessions" DROP CONSTRAINT "sessions_acting";--> statement-breakpoint
ALTER TABLE "activities" ADD COLUMN "errand_id" uuid;--> statement-breakpoint
ALTER TABLE "sessions" ADD COLUMN "errand_id" uuid;--> statement-breakpoint
CREATE INDEX "activities_errand_id_id_index" ON "activities" ("errand_id","id") WHERE "errand_id" is not null;--> statement-breakpoint
CREATE INDEX "errands_customer_id_id_index" ON "errands" ("customer_id","id");--> statement-breakpoint
CREATE INDEX "errands_admin_id_index" ON "errands" ("admin_id");--> statement-breakpoint
CREATE INDEX "errands_contact_id_index" ON "errands" ("contact_id");--> statement-breakpoint
CREATE INDEX "sessions_errand_id_index" ON "sessions" ("errand_id");--> statement-breakpoint
ALTER TABLE "errands" ADD CONSTRAINT "errands_customer_id_customers_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "errands" ADD CONSTRAINT "errands_admin_id_admins_id_fkey" FOREIGN KEY ("admin_id") REFERENCES "admins"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "errands" ADD CONSTRAINT "errands_contact_id_contacts_id_fkey" FOREIGN KEY ("contact_id") REFERENCES "contacts"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_errand_id_errands_id_fkey" FOREIGN KEY ("errand_id") REFERENCES "errands"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_errand" CHECK (case when "admin_id" is not null and "customer_id" is not null then "errand_id" is not null and num_nonnulls("key_id", "from_id") = 1 else num_nonnulls("errand_id", "from_id") = 0 end);
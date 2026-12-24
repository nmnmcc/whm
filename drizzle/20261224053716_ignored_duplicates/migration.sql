CREATE TABLE "ignored_duplicates" (
	"older_id" uuid,
	"newer_id" uuid,
	"admin_id" uuid,
	"ignored_at" timestamptz DEFAULT now() NOT NULL,
	CONSTRAINT "ignored_duplicates_pkey" PRIMARY KEY("older_id","newer_id"),
	CONSTRAINT "ignored_duplicates_order" CHECK ("older_id" < "newer_id")
);
--> statement-breakpoint
CREATE INDEX "ignored_duplicates_newer_id_index" ON "ignored_duplicates" ("newer_id");--> statement-breakpoint
CREATE INDEX "ignored_duplicates_admin_id_index" ON "ignored_duplicates" ("admin_id");--> statement-breakpoint
ALTER TABLE "ignored_duplicates" ADD CONSTRAINT "ignored_duplicates_older_id_customers_id_fkey" FOREIGN KEY ("older_id") REFERENCES "customers"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "ignored_duplicates" ADD CONSTRAINT "ignored_duplicates_newer_id_customers_id_fkey" FOREIGN KEY ("newer_id") REFERENCES "customers"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "ignored_duplicates" ADD CONSTRAINT "ignored_duplicates_admin_id_admins_id_fkey" FOREIGN KEY ("admin_id") REFERENCES "admins"("id") ON DELETE SET NULL;--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON ignored_duplicates FOR EACH STATEMENT EXECUTE FUNCTION note_change();

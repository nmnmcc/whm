CREATE TABLE "setting_drafts" (
	"rule" text PRIMARY KEY,
	"value" jsonb,
	"admin_id" uuid,
	"changed_at" timestamptz NOT NULL
);
--> statement-breakpoint
CREATE TABLE "setting_versions" (
	"number" integer PRIMARY KEY,
	"value" jsonb NOT NULL,
	"rules" text[] NOT NULL,
	"note" text NOT NULL,
	"admin_id" uuid,
	"published_at" timestamptz NOT NULL
);
--> statement-breakpoint
-- Renewals are invoiced by how much is paid at once and no more by every cycle, each group as many days before as one of it was.
UPDATE "settings" SET "value" = ("value" - 'invoiceDaysFor') || jsonb_build_object('invoiceDaysBefore', jsonb_build_object(
		'months', coalesce(nullif("value" #> '{invoiceDaysFor,monthly}', 'null'), "value" -> 'invoiceDaysBefore'),
		'years', coalesce(nullif("value" #> '{invoiceDaysFor,annually}', 'null'), "value" -> 'invoiceDaysBefore'),
		'domains', coalesce(nullif("value" #> '{invoiceDaysFor,domains}', 'null'), "value" -> 'invoiceDaysBefore')))
	WHERE "key" = 'settings' AND jsonb_typeof("value" -> 'invoiceDaysBefore') = 'number';--> statement-breakpoint
-- The rules that hold are the first version, without what no version keeps.
INSERT INTO "setting_versions" ("number", "value", "rules", "note", "published_at")
	SELECT 1, "value" - '{ownWords,sendMails,lookFiles}'::text[], '{}', '', now() FROM "settings" WHERE "key" = 'settings';--> statement-breakpoint
CREATE INDEX "setting_drafts_admin_id_index" ON "setting_drafts" ("admin_id");--> statement-breakpoint
CREATE INDEX "setting_versions_admin_id_index" ON "setting_versions" ("admin_id");--> statement-breakpoint
ALTER TABLE "setting_drafts" ADD CONSTRAINT "setting_drafts_admin_id_admins_id_fkey" FOREIGN KEY ("admin_id") REFERENCES "admins"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "setting_versions" ADD CONSTRAINT "setting_versions_admin_id_admins_id_fkey" FOREIGN KEY ("admin_id") REFERENCES "admins"("id") ON DELETE SET NULL;--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON setting_drafts
	FOR EACH STATEMENT EXECUTE FUNCTION note_change();--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON setting_versions
	FOR EACH STATEMENT EXECUTE FUNCTION note_change();

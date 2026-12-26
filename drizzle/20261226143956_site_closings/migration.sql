CREATE TABLE "site_closings" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"starts_at" timestamptz NOT NULL,
	"ends_at" timestamptz,
	"announced_for" integer NOT NULL,
	"text" jsonb NOT NULL,
	"url" jsonb,
	"admin_id" uuid,
	"created_at" timestamptz DEFAULT now() NOT NULL,
	CONSTRAINT "site_closings_end" CHECK ("ends_at" is null or "ends_at" >= "starts_at")
);
--> statement-breakpoint
CREATE INDEX "site_closings_starts_at_index" ON "site_closings" ("starts_at");--> statement-breakpoint
CREATE INDEX "site_closings_admin_id_index" ON "site_closings" ("admin_id");--> statement-breakpoint
ALTER TABLE "site_closings" ADD CONSTRAINT "site_closings_admin_id_admins_id_fkey" FOREIGN KEY ("admin_id") REFERENCES "admins"("id") ON DELETE SET NULL;
--> statement-breakpoint
-- The pages are closed by a closing now, and no longer by three rules.
ALTER TABLE "site_closings" ADD CONSTRAINT "site_closings_apart" EXCLUDE USING gist (tstzrange("starts_at", "ends_at") WITH &&);
--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON site_closings
	FOR EACH STATEMENT EXECUTE FUNCTION note_change();
--> statement-breakpoint
INSERT INTO "site_closings" ("starts_at", "announced_for", "text", "url")
SELECT now(), 0, coalesce("value" -> 'maintenanceText', '{}'), nullif("value" -> 'maintenanceUrl', 'null')
FROM "settings" WHERE "key" = 'settings' AND "value" -> 'maintenance' = 'true';
--> statement-breakpoint
UPDATE "settings" SET "value" = "value" - '{maintenance,maintenanceText,maintenanceUrl}'::text[] WHERE "key" = 'settings';
--> statement-breakpoint
UPDATE "setting_versions" SET "value" = "value" - '{maintenance,maintenanceText,maintenanceUrl}'::text[],
  "rules" = array_remove(array_remove(array_remove("rules", 'maintenance'), 'maintenanceText'), 'maintenanceUrl');
--> statement-breakpoint
DELETE FROM "setting_drafts" WHERE "rule" IN ('maintenance', 'maintenanceText', 'maintenanceUrl');

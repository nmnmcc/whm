CREATE TABLE "look_files" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"kind" text NOT NULL,
	"name" text NOT NULL,
	"type" text NOT NULL,
	"width" double precision NOT NULL,
	"height" double precision NOT NULL,
	"stored_as" text NOT NULL UNIQUE,
	"store_id" uuid,
	"created_at" timestamptz NOT NULL
);
--> statement-breakpoint
CREATE INDEX "look_files_store_id_index" ON "look_files" ("store_id");--> statement-breakpoint
ALTER TABLE "look_files" ADD CONSTRAINT "look_files_store_id_stores_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id");--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON "look_files" FOR EACH STATEMENT EXECUTE FUNCTION note_change();
--> statement-breakpoint
-- The files that there are become records, which the rules of every version name from now on.
INSERT INTO "look_files" ("kind", "name", "type", "width", "height", "stored_as", "store_id", "created_at")
SELECT file.key, file.key || '.' || (file.value ->> 'type'), file.value ->> 'type', (file.value ->> 'width')::double precision,
  (file.value ->> 'height')::double precision, file.value ->> 'storedAs', (file.value ->> 'storeId')::uuid, now()
FROM "settings", jsonb_each("settings"."value" -> 'lookFiles') AS file
WHERE "settings"."key" = 'settings' AND jsonb_typeof(file.value) = 'object';
--> statement-breakpoint
WITH named AS (
  SELECT coalesce(jsonb_object_agg("kind", jsonb_build_object('id', "id", 'name', "name", 'type', "type", 'width', "width", 'height', "height")), '{}') AS files
  FROM "look_files"
), versions AS (
  UPDATE "setting_versions" SET "value" = "value" || named.files FROM named
)
UPDATE "settings" SET "value" = ("value" - 'lookFiles') || named.files FROM named WHERE "key" = 'settings';

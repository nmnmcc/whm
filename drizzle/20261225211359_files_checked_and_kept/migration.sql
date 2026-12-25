ALTER TYPE "daily_task" ADD VALUE 'check_files' BEFORE 'announce_work';--> statement-breakpoint
CREATE TABLE "former_files" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"download_id" uuid NOT NULL,
	"name" text NOT NULL,
	"size" bigint NOT NULL,
	"stored_as" text NOT NULL UNIQUE,
	"store_id" uuid,
	"kept_until" timestamptz NOT NULL
);
--> statement-breakpoint
ALTER TABLE "downloads" ADD COLUMN "checked_at" timestamptz;--> statement-breakpoint
ALTER TABLE "downloads" ADD COLUMN "problem" jsonb;--> statement-breakpoint
-- Their files are now found by name or address too.
UPDATE "downloads" SET "searchable" = "searchable" || E'\n' || upper(coalesce("name", "url"));--> statement-breakpoint
-- How large a picture is stands in its file, which a migration does not read. They have to be uploaded again.
DELETE FROM "pictures";--> statement-breakpoint
ALTER TABLE "pictures" ADD COLUMN "width" integer NOT NULL;--> statement-breakpoint
ALTER TABLE "pictures" ADD COLUMN "height" integer NOT NULL;--> statement-breakpoint
ALTER TABLE "pictures" ADD COLUMN "since" timestamptz DEFAULT now() NOT NULL;--> statement-breakpoint
CREATE INDEX "former_files_download_id_index" ON "former_files" ("download_id");--> statement-breakpoint
CREATE INDEX "former_files_store_id_index" ON "former_files" ("store_id");--> statement-breakpoint
CREATE INDEX "ticket_replies_with_pictures" ON "ticket_replies" ("id") WHERE "message" like '%](pictures/%';--> statement-breakpoint
ALTER TABLE "former_files" ADD CONSTRAINT "former_files_download_id_downloads_id_fkey" FOREIGN KEY ("download_id") REFERENCES "downloads"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "former_files" ADD CONSTRAINT "former_files_store_id_stores_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id");--> statement-breakpoint
ALTER TABLE "downloads" ADD CONSTRAINT "downloads_problem" CHECK ("problem" is null or "checked_at" is not null);--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON "former_files"
FOR EACH STATEMENT EXECUTE FUNCTION note_change();

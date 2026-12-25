CREATE TYPE "note_reader" AS ENUM('Self', 'Role', 'Everyone');--> statement-breakpoint
CREATE TABLE "staff_note_versions" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"note_id" uuid NOT NULL,
	"title" text NOT NULL,
	"text" text NOT NULL,
	"editor_id" uuid NOT NULL,
	"created_at" timestamptz NOT NULL
);
--> statement-breakpoint
CREATE TABLE "staff_notes" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"author_id" uuid NOT NULL,
	"reader" "note_reader" NOT NULL,
	"role_id" uuid,
	"readers_change" boolean NOT NULL,
	"pinned" boolean NOT NULL,
	"about" jsonb,
	CONSTRAINT "staff_notes_reader" CHECK (("reader" = 'Role') = ("role_id" is not null))
);
--> statement-breakpoint
ALTER TABLE "board_note_roles" DROP CONSTRAINT "board_note_roles_note_id_board_notes_id_fkey";--> statement-breakpoint
DROP TABLE "board_note_roles";--> statement-breakpoint
DROP TABLE "board_notes";--> statement-breakpoint
DROP TABLE "notebooks";--> statement-breakpoint
CREATE INDEX "staff_note_versions_note_id_id_index" ON "staff_note_versions" ("note_id","id");--> statement-breakpoint
CREATE INDEX "staff_notes_author_id_index" ON "staff_notes" ("author_id");--> statement-breakpoint
CREATE INDEX "staff_notes_about" ON "staff_notes" (("about" ->> 'id'));--> statement-breakpoint
ALTER TABLE "staff_note_versions" ADD CONSTRAINT "staff_note_versions_note_id_staff_notes_id_fkey" FOREIGN KEY ("note_id") REFERENCES "staff_notes"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "staff_note_versions" ADD CONSTRAINT "staff_note_versions_editor_id_admins_id_fkey" FOREIGN KEY ("editor_id") REFERENCES "admins"("id");--> statement-breakpoint
ALTER TABLE "staff_notes" ADD CONSTRAINT "staff_notes_author_id_admins_id_fkey" FOREIGN KEY ("author_id") REFERENCES "admins"("id");--> statement-breakpoint
ALTER TABLE "staff_notes" ADD CONSTRAINT "staff_notes_role_id_roles_id_fkey" FOREIGN KEY ("role_id") REFERENCES "roles"("id");--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON staff_notes FOR EACH STATEMENT EXECUTE FUNCTION note_change();--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON staff_note_versions FOR EACH STATEMENT EXECUTE FUNCTION note_change();
CREATE TABLE "todo_steps" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"todo_id" uuid NOT NULL,
	"title" text NOT NULL,
	"position" integer NOT NULL,
	"done_at" timestamptz
);
--> statement-breakpoint
DROP INDEX "todos_status_id_index";--> statement-breakpoint
ALTER TABLE "todos" ADD COLUMN "author_id" uuid;--> statement-breakpoint
ALTER TABLE "todos" ADD COLUMN "done_at" timestamptz;--> statement-breakpoint
UPDATE "todos" SET "done_at" = "created_at" WHERE "status" = 'done';--> statement-breakpoint
INSERT INTO "todo_steps" ("todo_id", "title", "position", "done_at")
  SELECT "todos"."id", "step" ->> 'title', "place", ("step" ->> 'doneAt')::timestamptz
  FROM "todos", jsonb_array_elements("steps") WITH ORDINALITY AS "each" ("step", "place");--> statement-breakpoint
DROP INDEX "todos_one_open";--> statement-breakpoint
DROP INDEX "todos_open";--> statement-breakpoint
ALTER TABLE "todos" DROP COLUMN "status";--> statement-breakpoint
ALTER TABLE "todos" DROP COLUMN "steps";--> statement-breakpoint
CREATE UNIQUE INDEX "todos_one_open" ON "todos" (("about" ->> 'id'),"work") WHERE "done_at" is null;--> statement-breakpoint
CREATE INDEX "todos_open" ON "todos" ("due_on") WHERE "done_at" is null;--> statement-breakpoint
CREATE INDEX "todo_steps_todo_id_position_index" ON "todo_steps" ("todo_id","position");--> statement-breakpoint
CREATE INDEX "todos_done" ON "todos" ("id") WHERE "done_at" is not null;--> statement-breakpoint
ALTER TABLE "todo_steps" ADD CONSTRAINT "todo_steps_todo_id_todos_id_fkey" FOREIGN KEY ("todo_id") REFERENCES "todos"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "todos" ADD CONSTRAINT "todos_author_id_admins_id_fkey" FOREIGN KEY ("author_id") REFERENCES "admins"("id") ON DELETE SET NULL;--> statement-breakpoint
DROP TYPE "todo_status";--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON "todo_steps"
  FOR EACH STATEMENT EXECUTE FUNCTION note_change();

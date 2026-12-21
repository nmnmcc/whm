CREATE TYPE "hand_work" AS ENUM('register', 'transfer', 'renew');--> statement-breakpoint
CREATE TYPE "todo_status" AS ENUM('new', 'pending', 'in_progress', 'postponed', 'done');--> statement-breakpoint
CREATE TABLE "board_note_roles" (
	"note_id" uuid,
	"role_id" uuid,
	"may_change" boolean,
	CONSTRAINT "board_note_roles_pkey" PRIMARY KEY("note_id","role_id","may_change")
);
--> statement-breakpoint
CREATE TABLE "board_notes" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"title" text NOT NULL,
	"text" text NOT NULL,
	"hue" text,
	"author_id" uuid,
	"changed_at" timestamptz NOT NULL
);
--> statement-breakpoint
CREATE TABLE "notebooks" (
	"admin_id" uuid PRIMARY KEY,
	"text" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "todos" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"title" text NOT NULL,
	"text" text NOT NULL,
	"due_on" date,
	"assignee_id" uuid,
	"status" "todo_status" DEFAULT 'new'::"todo_status" NOT NULL,
	"domain_id" uuid,
	"work" "hand_work",
	"created_at" timestamptz DEFAULT now() NOT NULL,
	CONSTRAINT "todos_work_of_domain" CHECK (("domain_id" is null) = ("work" is null))
);
--> statement-breakpoint
CREATE UNIQUE INDEX "todos_one_open" ON "todos" ("domain_id","work") WHERE "status" <> 'done';--> statement-breakpoint
CREATE INDEX "todos_status_id_index" ON "todos" ("status","id");--> statement-breakpoint
ALTER TABLE "board_note_roles" ADD CONSTRAINT "board_note_roles_note_id_board_notes_id_fkey" FOREIGN KEY ("note_id") REFERENCES "board_notes"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "board_note_roles" ADD CONSTRAINT "board_note_roles_role_id_roles_id_fkey" FOREIGN KEY ("role_id") REFERENCES "roles"("id");--> statement-breakpoint
ALTER TABLE "board_notes" ADD CONSTRAINT "board_notes_author_id_admins_id_fkey" FOREIGN KEY ("author_id") REFERENCES "admins"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "notebooks" ADD CONSTRAINT "notebooks_admin_id_admins_id_fkey" FOREIGN KEY ("admin_id") REFERENCES "admins"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "todos" ADD CONSTRAINT "todos_assignee_id_admins_id_fkey" FOREIGN KEY ("assignee_id") REFERENCES "admins"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "todos" ADD CONSTRAINT "todos_domain_id_domains_id_fkey" FOREIGN KEY ("domain_id") REFERENCES "domains"("id") ON DELETE CASCADE;
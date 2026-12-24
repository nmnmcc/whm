CREATE TABLE "watches" (
	"admin_id" uuid NOT NULL,
	"about" jsonb NOT NULL,
	"since" timestamptz DEFAULT now() NOT NULL
);
--> statement-breakpoint
DROP INDEX "mentions_open";--> statement-breakpoint
ALTER TABLE "project_watchers" ADD COLUMN "since" timestamptz DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "ticket_watchers" ADD COLUMN "since" timestamptz DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "admins" ADD COLUMN "read_until" timestamptz DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "admins" ADD COLUMN "read_release" text;--> statement-breakpoint
UPDATE "admins" SET "read_until" = "open"."since" - interval '1 millisecond'
  FROM (SELECT "admin_id", min(uuid_extract_timestamp("id")) AS "since" FROM "mentions" WHERE NOT "done" GROUP BY "admin_id") AS "open"
  WHERE "admins"."id" = "open"."admin_id";--> statement-breakpoint
ALTER TABLE "mentions" DROP COLUMN "done";--> statement-breakpoint
CREATE INDEX "mentions_admin_id_id_index" ON "mentions" ("admin_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "watches_once" ON "watches" ("admin_id",("about" ->> 'id'));--> statement-breakpoint
CREATE INDEX "ticket_watchers_admin_id_index" ON "ticket_watchers" ("admin_id");--> statement-breakpoint
ALTER TABLE "watches" ADD CONSTRAINT "watches_admin_id_admins_id_fkey" FOREIGN KEY ("admin_id") REFERENCES "admins"("id") ON DELETE CASCADE;--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON "watches"
  FOR EACH STATEMENT EXECUTE FUNCTION note_change();

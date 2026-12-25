CREATE TABLE "digest_entries" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"admin_id" uuid NOT NULL,
	"mail_id" uuid NOT NULL,
	"subject" text NOT NULL,
	"link" text,
	"names" jsonb NOT NULL,
	"created_at" timestamptz NOT NULL,
	"told_at" timestamptz,
	CONSTRAINT "digest_entries_admin_id_mail_id_unique" UNIQUE("admin_id","mail_id")
);
--> statement-breakpoint
ALTER TABLE "admins" ADD COLUMN "digest_hour" integer DEFAULT 7 NOT NULL;--> statement-breakpoint
CREATE INDEX "digest_entries_admin_id_told_at_index" ON "digest_entries" ("admin_id","told_at");--> statement-breakpoint
ALTER TABLE "digest_entries" ADD CONSTRAINT "digest_entries_admin_id_admins_id_fkey" FOREIGN KEY ("admin_id") REFERENCES "admins"("id") ON DELETE CASCADE;--> statement-breakpoint
-- Whoever had mails about something goes on to have each at once.
UPDATE "admins" SET "notices" = (
	SELECT coalesce(jsonb_object_agg(notice, 'now'), '{}') FROM jsonb_array_elements_text("notices") AS notice
);

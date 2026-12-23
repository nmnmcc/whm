CREATE TABLE "reply_reminders" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"minutes" integer NOT NULL,
	"is_for_all" boolean NOT NULL,
	"admin_id" uuid,
	CONSTRAINT "reply_reminders_once" UNIQUE NULLS NOT DISTINCT("minutes","is_for_all","admin_id"),
	CONSTRAINT "reply_reminders_reader" CHECK (not "is_for_all" or "admin_id" is null)
);
--> statement-breakpoint
CREATE TABLE "reply_times" (
	"id" boolean PRIMARY KEY DEFAULT true,
	"week" jsonb NOT NULL,
	"rest_days" jsonb NOT NULL,
	"targets" jsonb NOT NULL,
	"shows_targets" boolean NOT NULL,
	"shows_hours" boolean NOT NULL,
	CONSTRAINT "reply_times_one" CHECK ("id")
);
--> statement-breakpoint
CREATE TABLE "ticket_reminders" (
	"reply_id" uuid,
	"reminder_id" uuid,
	CONSTRAINT "ticket_reminders_pkey" PRIMARY KEY("reply_id","reminder_id")
);
--> statement-breakpoint
CREATE TABLE "ticket_waits" (
	"reply_id" uuid PRIMARY KEY,
	"is_first" boolean NOT NULL,
	"priority" "priority" NOT NULL,
	"due_at" timestamptz,
	"answered_at" timestamptz
);
--> statement-breakpoint
ALTER TABLE "departments" ADD COLUMN "targets" jsonb DEFAULT '{"high":null,"medium":null,"low":null,"next":null}' NOT NULL;--> statement-breakpoint
CREATE INDEX "reply_reminders_admin_id_index" ON "reply_reminders" ("admin_id");--> statement-breakpoint
CREATE INDEX "ticket_reminders_reminder_id_index" ON "ticket_reminders" ("reminder_id");--> statement-breakpoint
CREATE INDEX "ticket_waits_open" ON "ticket_waits" ("due_at") WHERE "answered_at" is null;--> statement-breakpoint
ALTER TABLE "reply_reminders" ADD CONSTRAINT "reply_reminders_admin_id_admins_id_fkey" FOREIGN KEY ("admin_id") REFERENCES "admins"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "ticket_reminders" ADD CONSTRAINT "ticket_reminders_reply_id_ticket_waits_reply_id_fkey" FOREIGN KEY ("reply_id") REFERENCES "ticket_waits"("reply_id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "ticket_reminders" ADD CONSTRAINT "ticket_reminders_reminder_id_reply_reminders_id_fkey" FOREIGN KEY ("reminder_id") REFERENCES "reply_reminders"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "ticket_waits" ADD CONSTRAINT "ticket_waits_reply_id_ticket_replies_id_fkey" FOREIGN KEY ("reply_id") REFERENCES "ticket_replies"("id") ON DELETE CASCADE;
--> statement-breakpoint
-- Who waits already is known, and nothing was promised to them.
INSERT INTO "ticket_waits" ("reply_id", "is_first", "priority")
SELECT "asked"."id", NOT EXISTS (
  SELECT FROM "ticket_replies" AS "answer"
  WHERE "answer"."ticket_id" = "tickets"."id" AND "answer"."author" = 'staff' AND NOT "answer"."internal"
), "tickets"."priority"
FROM "tickets" CROSS JOIN LATERAL (
  SELECT "said"."id" FROM "ticket_replies" AS "said"
  WHERE "said"."ticket_id" = "tickets"."id" AND "said"."author" <> 'staff' AND NOT "said"."held" AND NOT EXISTS (
    SELECT FROM "ticket_replies" AS "answer"
    WHERE "answer"."ticket_id" = "tickets"."id" AND "answer"."author" = 'staff' AND NOT "answer"."internal"
      AND "answer"."id" > "said"."id"
  )
  ORDER BY "said"."id" LIMIT 1
) AS "asked";
--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON reply_times
  FOR EACH STATEMENT EXECUTE FUNCTION note_change();
--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON reply_reminders
  FOR EACH STATEMENT EXECUTE FUNCTION note_change();
--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON ticket_waits
  FOR EACH STATEMENT EXECUTE FUNCTION note_change();
--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON ticket_reminders
  FOR EACH STATEMENT EXECUTE FUNCTION note_change();

CREATE TABLE "canned_reply_uses" (
	"canned_reply_id" uuid,
	"reply_id" uuid,
	CONSTRAINT "canned_reply_uses_pkey" PRIMARY KEY("canned_reply_id","reply_id")
);
--> statement-breakpoint
-- What is there is in the language of the operator.
UPDATE canned_replies SET message = jsonb_build_object(
  coalesce((SELECT value #>> '{}' FROM settings WHERE key = 'language'), 'en'), message)::text;
--> statement-breakpoint
ALTER TABLE "canned_replies" ALTER COLUMN "message" SET DATA TYPE jsonb USING "message"::jsonb;--> statement-breakpoint
CREATE INDEX "canned_reply_uses_reply_id_index" ON "canned_reply_uses" ("reply_id");--> statement-breakpoint
ALTER TABLE "canned_reply_uses" ADD CONSTRAINT "canned_reply_uses_canned_reply_id_canned_replies_id_fkey" FOREIGN KEY ("canned_reply_id") REFERENCES "canned_replies"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "canned_reply_uses" ADD CONSTRAINT "canned_reply_uses_reply_id_ticket_replies_id_fkey" FOREIGN KEY ("reply_id") REFERENCES "ticket_replies"("id") ON DELETE CASCADE;--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON canned_reply_uses
  FOR EACH STATEMENT EXECUTE FUNCTION note_change();

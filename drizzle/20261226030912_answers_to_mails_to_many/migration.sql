CREATE TYPE "passed_over" AS ENUM('staff', 'news');--> statement-breakpoint
ALTER TABLE "follow_up_mails" ADD COLUMN "due_on" date;--> statement-breakpoint
ALTER TABLE "follow_up_mails" ADD COLUMN "passed_over" "passed_over";--> statement-breakpoint
-- Until now a mail was kept back only from those who want no more news, and it was due when it went out.
UPDATE "follow_up_mails" SET
	"due_on" = coalesce("sent_at", uuid_extract_timestamp("mail_id"), now())::date,
	"passed_over" = CASE WHEN "sent_at" IS NULL THEN 'news'::"passed_over" END;--> statement-breakpoint
ALTER TABLE "follow_up_mails" ALTER COLUMN "due_on" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "incoming_mails" ADD COLUMN "answers" uuid;--> statement-breakpoint
ALTER TABLE "follow_up_mails" ALTER COLUMN "sent_at" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "follow_up_mails" ADD CONSTRAINT "follow_up_mails_mail_id_unique" UNIQUE("mail_id");--> statement-breakpoint
CREATE INDEX "incoming_mails_answers_index" ON "incoming_mails" ("answers");--> statement-breakpoint
ALTER TABLE "follow_up_mails" ADD CONSTRAINT "follow_up_mails_sent" CHECK (("sent_at" is null) = ("passed_over" is not null));
ALTER TABLE "incoming_mails" ADD COLUMN "department_id" uuid;--> statement-breakpoint
CREATE INDEX "incoming_mails_department_id_index" ON "incoming_mails" ("department_id");--> statement-breakpoint
ALTER TABLE "incoming_mails" ADD CONSTRAINT "incoming_mails_department_id_departments_id_fkey" FOREIGN KEY ("department_id") REFERENCES "departments"("id") ON DELETE SET NULL;--> statement-breakpoint
UPDATE incoming_mails SET department_id = departments.id FROM departments WHERE incoming_mails.recipient = departments.email;--> statement-breakpoint
UPDATE incoming_mails SET department_id = mail_accounts.department_id FROM mail_accounts
  WHERE incoming_mails.recipient = mail_accounts.address AND incoming_mails.department_id IS NULL;--> statement-breakpoint
-- The subject of a mail is for those who may read it.
UPDATE activities SET activity = activity - 'subject' WHERE activity ->> '_tag' = 'MailReturned';

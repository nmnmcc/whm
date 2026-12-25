CREATE TABLE "template_versions" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"template_id" uuid NOT NULL,
	"language" text NOT NULL,
	"draft" jsonb NOT NULL,
	"original" jsonb,
	"admin_id" uuid,
	"created_at" timestamptz DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "email_logs" ADD COLUMN "template_id" uuid;--> statement-breakpoint
CREATE INDEX "email_logs_message_sent_at_index" ON "email_logs" ("message","sent_at") WHERE "sent_at" is not null;--> statement-breakpoint
CREATE INDEX "email_logs_template_id_sent_at_index" ON "email_logs" ("template_id","sent_at") WHERE "template_id" is not null;--> statement-breakpoint
CREATE INDEX "template_versions_template_id_language_id_index" ON "template_versions" ("template_id","language","id");--> statement-breakpoint
CREATE INDEX "template_versions_admin_id_index" ON "template_versions" ("admin_id");--> statement-breakpoint
ALTER TABLE "email_logs" ADD CONSTRAINT "email_logs_template_id_mail_templates_id_fkey" FOREIGN KEY ("template_id") REFERENCES "mail_templates"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "template_versions" ADD CONSTRAINT "template_versions_template_id_mail_templates_id_fkey" FOREIGN KEY ("template_id") REFERENCES "mail_templates"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "template_versions" ADD CONSTRAINT "template_versions_admin_id_admins_id_fkey" FOREIGN KEY ("admin_id") REFERENCES "admins"("id") ON DELETE SET NULL;--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON template_versions FOR EACH STATEMENT EXECUTE FUNCTION note_change();

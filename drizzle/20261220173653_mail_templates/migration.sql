CREATE TABLE "mail_templates" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"message" text CONSTRAINT "mail_templates_message_once" UNIQUE,
	"name" text CONSTRAINT "mail_templates_name_taken" UNIQUE,
	"topic" text,
	"drafts" jsonb DEFAULT '{}' NOT NULL,
	"disabled" boolean DEFAULT false NOT NULL,
	"delivery" jsonb DEFAULT '{"senderName":null,"senderAddress":null,"copies":[],"blindCopies":[]}' NOT NULL,
	CONSTRAINT "mail_templates_either" CHECK (case when "message" is null
        then "name" is not null and "topic" is not null and "drafts" <> '{}' and not "disabled"
        else "name" is null and "topic" is null end)
);
--> statement-breakpoint
CREATE TABLE "template_files" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"template_id" uuid NOT NULL,
	"name" text NOT NULL,
	"size" bigint NOT NULL,
	"stored_as" text NOT NULL UNIQUE
);
--> statement-breakpoint
CREATE INDEX "template_files_template_id_index" ON "template_files" ("template_id");--> statement-breakpoint
ALTER TABLE "template_files" ADD CONSTRAINT "template_files_template_id_mail_templates_id_fkey" FOREIGN KEY ("template_id") REFERENCES "mail_templates"("id") ON DELETE CASCADE;
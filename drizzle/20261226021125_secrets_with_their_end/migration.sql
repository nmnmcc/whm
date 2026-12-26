CREATE TABLE "connection_secrets" (
	"connection" text,
	"setting" text,
	"changed_at" timestamptz,
	"admin_id" uuid,
	"ends_on" date,
	CONSTRAINT "connection_secrets_pkey" PRIMARY KEY("connection","setting")
);
--> statement-breakpoint
CREATE TABLE "mail_account_days" (
	"account_id" uuid,
	"day" date,
	"worked" integer NOT NULL,
	"failed" integer NOT NULL,
	CONSTRAINT "mail_account_days_pkey" PRIMARY KEY("account_id","day")
);
--> statement-breakpoint
INSERT INTO "connection_secrets" ("connection", "setting", "changed_at", "admin_id") SELECT "account", "setting", "changed_at", "admin_id" FROM "module_secrets";--> statement-breakpoint
DROP TABLE "module_secrets";--> statement-breakpoint
ALTER TABLE "email_logs" ADD COLUMN "account_id" uuid;--> statement-breakpoint
ALTER TABLE "incoming_mails" ADD COLUMN "account_id" uuid;--> statement-breakpoint
CREATE INDEX "email_logs_account_id_id_index" ON "email_logs" ("account_id","id");--> statement-breakpoint
CREATE INDEX "incoming_mails_account_id_created_at_index" ON "incoming_mails" ("account_id","created_at");--> statement-breakpoint
ALTER TABLE "connection_secrets" ADD CONSTRAINT "connection_secrets_admin_id_admins_id_fkey" FOREIGN KEY ("admin_id") REFERENCES "admins"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "mail_account_days" ADD CONSTRAINT "mail_account_days_account_id_mail_accounts_id_fkey" FOREIGN KEY ("account_id") REFERENCES "mail_accounts"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "incoming_mails" ADD CONSTRAINT "incoming_mails_account_id_mail_accounts_id_fkey" FOREIGN KEY ("account_id") REFERENCES "mail_accounts"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE email_logs ADD CONSTRAINT email_logs_account_id_mail_accounts_id_fkey
  FOREIGN KEY (account_id) REFERENCES mail_accounts (id) ON DELETE SET NULL;--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON connection_secrets FOR EACH STATEMENT EXECUTE FUNCTION note_change();

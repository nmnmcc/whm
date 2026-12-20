CREATE TABLE "mail_accounts" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"address" text NOT NULL,
	"service" jsonb NOT NULL,
	"secret" bytea NOT NULL,
	"grant" bytea,
	"department_id" uuid,
	"sends" boolean DEFAULT false NOT NULL,
	"due_at" timestamptz DEFAULT now() NOT NULL,
	"read_at" timestamptz,
	"trouble" text,
	"failures" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "mail_accounts_address_lower" CHECK ("address" = lower("address"))
);
--> statement-breakpoint
CREATE TABLE "taken_mails" (
	"account_id" uuid,
	"validity" bigint,
	"uid" bigint,
	CONSTRAINT "taken_mails_pkey" PRIMARY KEY("account_id","validity","uid")
);
--> statement-breakpoint
CREATE UNIQUE INDEX "mail_accounts_read_once" ON "mail_accounts" ("address") WHERE "department_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "mail_accounts_one_sends" ON "mail_accounts" ("sends") WHERE "sends";--> statement-breakpoint
ALTER TABLE "mail_accounts" ADD CONSTRAINT "mail_accounts_department_id_departments_id_fkey" FOREIGN KEY ("department_id") REFERENCES "departments"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "taken_mails" ADD CONSTRAINT "taken_mails_account_id_mail_accounts_id_fkey" FOREIGN KEY ("account_id") REFERENCES "mail_accounts"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "email_logs" DROP CONSTRAINT "email_logs_outcome", ADD CONSTRAINT "email_logs_outcome" CHECK ("sent_at" is null or "error" is null);
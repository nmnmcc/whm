ALTER TYPE "daily_task" ADD VALUE 'announce_work' BEFORE 'follow_up';--> statement-breakpoint
CREATE TABLE "followers" (
	"email" text PRIMARY KEY,
	"language" text NOT NULL,
	"since" timestamptz NOT NULL,
	CONSTRAINT "followers_email_lower" CHECK ("email" = lower("email"))
);
--> statement-breakpoint
CREATE TABLE "issue_followings" (
	"customer_id" uuid,
	"issue_id" uuid,
	"is_followed" boolean NOT NULL,
	CONSTRAINT "issue_followings_pkey" PRIMARY KEY("customer_id","issue_id")
);
--> statement-breakpoint
CREATE TABLE "server_followings" (
	"customer_id" uuid,
	"server_id" uuid,
	"is_followed" boolean NOT NULL,
	CONSTRAINT "server_followings_pkey" PRIMARY KEY("customer_id","server_id")
);
--> statement-breakpoint
ALTER TABLE "customers" ADD COLUMN "network_news" jsonb DEFAULT '["outage","maintenance"]' NOT NULL;--> statement-breakpoint
ALTER TABLE "network_issues" ADD COLUMN "mailed_at" timestamptz;--> statement-breakpoint
ALTER TABLE "customers" ALTER COLUMN "mail_kinds" SET DEFAULT '["general","invoice","product","domain","support","network","affiliate"]';--> statement-breakpoint
CREATE INDEX "issue_followings_issue_id_index" ON "issue_followings" ("issue_id");--> statement-breakpoint
CREATE INDEX "server_followings_server_id_index" ON "server_followings" ("server_id");--> statement-breakpoint
ALTER TABLE "issue_followings" ADD CONSTRAINT "issue_followings_customer_id_customers_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "issue_followings" ADD CONSTRAINT "issue_followings_issue_id_network_issues_id_fkey" FOREIGN KEY ("issue_id") REFERENCES "network_issues"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "server_followings" ADD CONSTRAINT "server_followings_customer_id_customers_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "server_followings" ADD CONSTRAINT "server_followings_server_id_servers_id_fkey" FOREIGN KEY ("server_id") REFERENCES "servers"("id") ON DELETE CASCADE;--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON "followers" FOR EACH STATEMENT EXECUTE FUNCTION note_change();--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON "issue_followings" FOR EACH STATEMENT EXECUTE FUNCTION note_change();--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON "server_followings" FOR EACH STATEMENT EXECUTE FUNCTION note_change();--> statement-breakpoint
UPDATE "customers" SET "mail_kinds" = "mail_kinds" || '["network"]';

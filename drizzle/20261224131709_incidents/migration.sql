ALTER TYPE "issue_status" ADD VALUE 'identified' BEFORE 'in_progress';--> statement-breakpoint
CREATE TABLE "issue_summaries" (
	"issue_id" uuid PRIMARY KEY,
	"body" jsonb NOT NULL,
	"measures" jsonb NOT NULL,
	"admin_id" uuid,
	"published_at" timestamptz
);
--> statement-breakpoint
CREATE TABLE "issue_updates" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"issue_id" uuid NOT NULL,
	"status" "issue_status" NOT NULL,
	"body" jsonb NOT NULL,
	"admin_id" uuid,
	"posted_at" timestamptz NOT NULL
);
--> statement-breakpoint
ALTER TABLE "network_issues" ADD COLUMN "parts" jsonb DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE "network_issues" ALTER COLUMN "parts" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "network_issues" ADD COLUMN "next_at" timestamptz;--> statement-breakpoint
INSERT INTO "issue_updates" ("issue_id", "status", "body", "posted_at") SELECT "id", "status", "body", "updated_at" FROM "network_issues";--> statement-breakpoint
UPDATE "network_issues" SET "ends_at" = greatest("starts_at", "updated_at") WHERE "status" = 'resolved' AND "ends_at" IS NULL;--> statement-breakpoint
ALTER TABLE "network_issues" DROP COLUMN "body";--> statement-breakpoint
ALTER TABLE "network_issues" ALTER COLUMN "status" DROP NOT NULL;--> statement-breakpoint
CREATE INDEX "issue_summaries_admin_id_index" ON "issue_summaries" ("admin_id");--> statement-breakpoint
CREATE INDEX "issue_updates_issue_id_index" ON "issue_updates" ("issue_id");--> statement-breakpoint
CREATE INDEX "issue_updates_admin_id_index" ON "issue_updates" ("admin_id");--> statement-breakpoint
CREATE INDEX "network_issues_server_id_index" ON "network_issues" ("server_id");--> statement-breakpoint
ALTER TABLE "issue_summaries" ADD CONSTRAINT "issue_summaries_issue_id_network_issues_id_fkey" FOREIGN KEY ("issue_id") REFERENCES "network_issues"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "issue_summaries" ADD CONSTRAINT "issue_summaries_admin_id_admins_id_fkey" FOREIGN KEY ("admin_id") REFERENCES "admins"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "issue_updates" ADD CONSTRAINT "issue_updates_issue_id_network_issues_id_fkey" FOREIGN KEY ("issue_id") REFERENCES "network_issues"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "issue_updates" ADD CONSTRAINT "issue_updates_admin_id_admins_id_fkey" FOREIGN KEY ("admin_id") REFERENCES "admins"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "network_issues" ADD CONSTRAINT "network_issues_end" CHECK ("ends_at" >= "starts_at");--> statement-breakpoint
ALTER TABLE "network_issues" ADD CONSTRAINT "network_issues_resolved" CHECK ("status" is distinct from 'resolved' or "ends_at" is not null);--> statement-breakpoint
ALTER TABLE "network_issues" ADD CONSTRAINT "network_issues_draft" CHECK ("status" is not null or ("ends_at" is null and "next_at" is null));--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON "issue_summaries" FOR EACH STATEMENT EXECUTE FUNCTION note_change();--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON "issue_updates" FOR EACH STATEMENT EXECUTE FUNCTION note_change();

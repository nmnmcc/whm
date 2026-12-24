CREATE TYPE "end_cause" AS ENUM('wish', 'unpaid', 'abuse', 'mistake', 'discontinued', 'other');--> statement-breakpoint
ALTER TYPE "daily_task" ADD VALUE 'resume' BEFORE 'suspend';--> statement-breakpoint
CREATE TABLE "password_links" (
	"service_id" uuid PRIMARY KEY,
	"customer_id" uuid NOT NULL,
	"digest" bytea NOT NULL,
	"expires_at" timestamptz NOT NULL
);
--> statement-breakpoint
ALTER TABLE "cancel_requests" ADD COLUMN "ends_on" date;--> statement-breakpoint
UPDATE "cancel_requests" SET "ends_on" = CASE
	WHEN "done" THEN coalesce("services"."terminated_on", "cancel_requests"."created_at"::date)
	WHEN "kind" = 'immediate' THEN "cancel_requests"."created_at"::date
	ELSE greatest("services"."next_due", "cancel_requests"."created_at"::date)
END FROM "services" WHERE "services"."id" = "cancel_requests"."service_id";--> statement-breakpoint
ALTER TABLE "cancel_requests" ALTER COLUMN "ends_on" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "cancel_requests" ADD COLUMN "cause" "end_cause" DEFAULT 'wish'::"end_cause" NOT NULL;--> statement-breakpoint
ALTER TABLE "cancel_requests" ADD COLUMN "is_refunded" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "cancel_requests" ADD COLUMN "is_mailed" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "services" ADD COLUMN "suspension_remark" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "services" ADD COLUMN "resumes_on" date;--> statement-breakpoint
ALTER TABLE "services" ADD COLUMN "billing_paused_on" date;--> statement-breakpoint
ALTER TABLE "cancel_requests" DROP COLUMN "kind";--> statement-breakpoint
CREATE UNIQUE INDEX "password_links_digest_index" ON "password_links" ("digest");--> statement-breakpoint
CREATE INDEX "password_links_customer_id_index" ON "password_links" ("customer_id");--> statement-breakpoint
CREATE INDEX "password_links_expires_at_index" ON "password_links" ("expires_at");--> statement-breakpoint
ALTER TABLE "password_links" ADD CONSTRAINT "password_links_service_id_services_id_fkey" FOREIGN KEY ("service_id") REFERENCES "services"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "password_links" ADD CONSTRAINT "password_links_customer_id_customers_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE CASCADE;--> statement-breakpoint
UPDATE "services" SET "suspension" = NULL, "suspended_on" = NULL WHERE "status" <> 'suspended';--> statement-breakpoint
ALTER TABLE "services" ADD CONSTRAINT "services_suspension" CHECK ("status" = 'suspended' or (num_nonnulls("suspension", "suspended_on", "resumes_on", "billing_paused_on") = 0
        and "suspension_remark" = ''));--> statement-breakpoint
DROP TYPE "cancel_kind";--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON password_links
  FOR EACH STATEMENT EXECUTE FUNCTION note_change();

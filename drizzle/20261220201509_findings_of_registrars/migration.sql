ALTER TYPE "domain_status" ADD VALUE 'pending_registration' BEFORE 'pending_transfer';--> statement-breakpoint
CREATE TABLE "domain_findings" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"domain_id" uuid NOT NULL,
	"recorded" jsonb NOT NULL,
	"found" jsonb NOT NULL,
	"is_taken" boolean NOT NULL,
	"found_at" timestamptz NOT NULL,
	"told_on" date
);
--> statement-breakpoint
ALTER TABLE "domains" ADD COLUMN "sync_asked_at" timestamptz;--> statement-breakpoint
DROP INDEX "domains_next_invoice";--> statement-breakpoint
CREATE INDEX "domains_next_invoice" ON "domains" ("next_invoice") WHERE "status" in ('active', 'grace');--> statement-breakpoint
CREATE INDEX "domain_findings_domain_id_index" ON "domain_findings" ("domain_id");--> statement-breakpoint
CREATE UNIQUE INDEX "domain_findings_one_open" ON "domain_findings" ("domain_id") WHERE not "is_taken";--> statement-breakpoint
CREATE INDEX "domain_findings_untold" ON "domain_findings" ("id") WHERE "told_on" is null;--> statement-breakpoint
CREATE INDEX "domain_findings_told_on_index" ON "domain_findings" ("told_on");--> statement-breakpoint
ALTER TABLE "domain_findings" ADD CONSTRAINT "domain_findings_domain_id_domains_id_fkey" FOREIGN KEY ("domain_id") REFERENCES "domains"("id");
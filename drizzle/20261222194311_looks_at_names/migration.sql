-- Names are looked at again within a day.
DELETE FROM "hosted_looks";--> statement-breakpoint
UPDATE "settings"
SET "value" = ("value" - 'lookAtHostedDomains') || jsonb_build_object('lookAtDomains', "value" -> 'lookAtHostedDomains')
WHERE "key" = 'settings' AND "value" -> 'lookAtHostedDomains' IS NOT NULL;--> statement-breakpoint
CREATE TABLE "looks" (
	"name" text PRIMARY KEY,
	"checked_at" timestamptz NOT NULL,
	"addresses" jsonb NOT NULL,
	"nameservers" jsonb,
	"certificate" jsonb NOT NULL,
	"certificate_state" "certificate_state" NOT NULL
);
--> statement-breakpoint
ALTER TABLE "hosted_looks" DROP COLUMN "checked_at";--> statement-breakpoint
ALTER TABLE "hosted_looks" DROP COLUMN "addresses";--> statement-breakpoint
ALTER TABLE "hosted_looks" DROP COLUMN "certificate";--> statement-breakpoint
ALTER TABLE "hosted_looks" DROP COLUMN "certificate_state";--> statement-breakpoint
CREATE INDEX "hosted_looks_domain_index" ON "hosted_looks" ("domain");--> statement-breakpoint
ALTER TABLE "hosted_looks" ADD CONSTRAINT "hosted_looks_domain_looks_name_fkey" FOREIGN KEY ("domain") REFERENCES "looks"("name") ON DELETE CASCADE;
--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON looks
  FOR EACH STATEMENT EXECUTE FUNCTION note_change();

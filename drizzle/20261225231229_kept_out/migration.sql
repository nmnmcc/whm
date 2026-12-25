CREATE TABLE "block_days" (
	"block_id" uuid,
	"day" date,
	"hits" integer NOT NULL,
	"last_at" timestamptz NOT NULL,
	CONSTRAINT "block_days_pkey" PRIMARY KEY("block_id","day")
);
--> statement-breakpoint
CREATE TABLE "captcha_days" (
	"day" date,
	"place" text,
	"asked" integer NOT NULL,
	"passed" integer NOT NULL,
	CONSTRAINT "captcha_days_pkey" PRIMARY KEY("day","place")
);
--> statement-breakpoint
CREATE TABLE "trusted_networks" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"network" cidr NOT NULL CONSTRAINT "trusted_networks_network_taken" UNIQUE,
	"name" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "blocks" DROP CONSTRAINT "blocks_network_taken";--> statement-breakpoint
ALTER TABLE "blocks" ADD COLUMN "areas" jsonb;--> statement-breakpoint
ALTER TABLE "blocks" ADD COLUMN "domain" text;--> statement-breakpoint
ALTER TABLE "blocks" ADD COLUMN "admin_id" uuid;--> statement-breakpoint
ALTER TABLE "blocks" ALTER COLUMN "network" DROP NOT NULL;--> statement-breakpoint
-- What was closed so far is so to the same: to everything, or to signing in as staff.
UPDATE "blocks" SET "areas" = CASE WHEN "is_automatic" THEN '["staff"]' ELSE '["everything"]' END::jsonb;--> statement-breakpoint
INSERT INTO "blocks" ("domain", "reason", "is_automatic") SELECT "domain", '', false FROM "mail_domains";--> statement-breakpoint
DROP TABLE "mail_domains";--> statement-breakpoint
-- What the rules named is a list of its own.
INSERT INTO "trusted_networks" ("network", "name")
	SELECT DISTINCT "network"::cidr, "network" FROM "settings", jsonb_array_elements_text(coalesce("value" -> 'trustedNetworks', '[]')) AS "network"
	WHERE "key" = 'settings';--> statement-breakpoint
UPDATE "settings" SET "value" = "value" - 'trustedNetworks' WHERE "key" = 'settings';--> statement-breakpoint
UPDATE "setting_versions" SET "value" = "value" - 'trustedNetworks', "rules" = array_remove("rules", 'trustedNetworks');--> statement-breakpoint
DELETE FROM "setting_drafts" WHERE "rule" = 'trustedNetworks';--> statement-breakpoint
UPDATE "activities" SET "activity" = jsonb_set("activity", '{record}', '"block"') WHERE "activity" ->> 'record' = 'mail_domain';--> statement-breakpoint
ALTER TABLE "blocks" ADD CONSTRAINT "blocks_domain_taken" UNIQUE("domain");--> statement-breakpoint
CREATE UNIQUE INDEX "blocks_network_taken" ON "blocks" ("network") WHERE not "is_automatic";--> statement-breakpoint
CREATE UNIQUE INDEX "blocks_network_paused" ON "blocks" ("network") WHERE "is_automatic";--> statement-breakpoint
ALTER TABLE "block_days" ADD CONSTRAINT "block_days_block_id_blocks_id_fkey" FOREIGN KEY ("block_id") REFERENCES "blocks"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "blocks" ADD CONSTRAINT "blocks_admin_id_admins_id_fkey" FOREIGN KEY ("admin_id") REFERENCES "admins"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "blocks" ADD CONSTRAINT "blocks_subject" CHECK (num_nonnulls("network", "domain") = 1 and ("network" is null) = ("areas" is null));--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON trusted_networks
	FOR EACH STATEMENT EXECUTE FUNCTION note_change();

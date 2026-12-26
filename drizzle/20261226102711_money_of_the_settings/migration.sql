ALTER TABLE "currencies" ADD COLUMN "published" double precision;--> statement-breakpoint
ALTER TABLE "currencies" ADD COLUMN "published_on" date;--> statement-breakpoint
ALTER TABLE "tax_rules" DROP CONSTRAINT "tax_rules_follows_state";--> statement-breakpoint
ALTER TABLE "tax_rules" ALTER COLUMN "follows" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "tax_rules" ALTER COLUMN "follows" DROP NOT NULL;--> statement-breakpoint
-- What has followed a state until now was for that state.
ALTER TABLE "tax_rules" ALTER COLUMN "follows" SET DATA TYPE text USING case when "follows" then "country" end;--> statement-breakpoint
ALTER TABLE "currencies" ADD CONSTRAINT "currencies_published" CHECK ("published" > 0);--> statement-breakpoint
ALTER TABLE "currencies" ADD CONSTRAINT "currencies_published_whole" CHECK (num_nulls("published", "published_on") in (0, 2));--> statement-breakpoint
ALTER TABLE "tax_rules" ADD CONSTRAINT "tax_rules_follows_state" CHECK ("follows" is null or "area" is null);

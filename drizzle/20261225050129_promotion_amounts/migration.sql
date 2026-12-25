ALTER TABLE "promotions" DROP CONSTRAINT "promotions_currency_currencies_code_fkey";--> statement-breakpoint
UPDATE "promotions" SET "discount" = jsonb_build_object('_tag', "discount" -> '_tag', 'amounts', jsonb_build_object("discount" ->> 'currency', "discount" -> 'amount')) WHERE "discount" ? 'amount';--> statement-breakpoint
ALTER TABLE "promotions" ADD COLUMN "is_stopped" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "domains" ADD COLUMN "first_discount" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "services" ADD COLUMN "first_discount" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "promotions" DROP COLUMN "currency";
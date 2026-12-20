ALTER TABLE "products" ADD COLUMN "renew_ahead" jsonb;--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_renew_ahead" CHECK ("renew_ahead" is null or "pay_type" = 'recurring');
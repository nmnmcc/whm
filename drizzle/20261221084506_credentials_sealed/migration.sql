DELETE FROM "pay_methods";--> statement-breakpoint
DELETE FROM "failures";--> statement-breakpoint
DO $$
BEGIN
  IF to_regclass('public.jobs') IS NOT NULL THEN
    EXECUTE 'DELETE FROM "jobs"';
  END IF;
END $$;--> statement-breakpoint
ALTER TABLE "pay_methods" DROP CONSTRAINT "pay_methods_customer_id_gateway_token_unique";--> statement-breakpoint
ALTER TABLE "pay_methods" DROP COLUMN "token";--> statement-breakpoint
ALTER TABLE "pay_methods" ADD COLUMN "token" bytea NOT NULL;--> statement-breakpoint
ALTER TABLE "pay_methods" ADD COLUMN "digest" bytea NOT NULL;--> statement-breakpoint
ALTER TABLE "failures" DROP COLUMN "job";--> statement-breakpoint
ALTER TABLE "failures" ADD COLUMN "job" bytea NOT NULL;--> statement-breakpoint
ALTER TABLE "pay_methods" ADD CONSTRAINT "pay_methods_customer_id_gateway_digest_unique" UNIQUE("customer_id","gateway","digest");

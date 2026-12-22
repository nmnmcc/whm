ALTER TYPE "daily_task" ADD VALUE 'erase' BEFORE 'move';--> statement-breakpoint
ALTER TABLE "module_logs" ADD COLUMN "customer_id" uuid;--> statement-breakpoint
-- What a mail or a job named before is not known, so it cannot be found when an account is erased.
DELETE FROM "email_logs";--> statement-breakpoint
DELETE FROM "failures";--> statement-breakpoint
DO $$
BEGIN
  -- The queue makes its table itself, when wsctl starts for the first time.
  IF to_regclass('public.jobs') IS NOT NULL THEN
    EXECUTE 'DELETE FROM "jobs"';
  END IF;
END $$;--> statement-breakpoint
ALTER TABLE "email_logs" ADD COLUMN "names" jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "failures" ADD COLUMN "names" jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "customers" ALTER COLUMN "email" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "referrals" ALTER COLUMN "service_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "customers" ALTER COLUMN "owner_id" DROP NOT NULL;--> statement-breakpoint
CREATE INDEX "module_logs_customer_id_index" ON "module_logs" ("customer_id");--> statement-breakpoint
ALTER TABLE "module_logs" ADD CONSTRAINT "module_logs_customer_id_customers_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "referrals" DROP CONSTRAINT "referrals_service_id_services_id_fkey", ADD CONSTRAINT "referrals_service_id_services_id_fkey" FOREIGN KEY ("service_id") REFERENCES "services"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "customers" ADD CONSTRAINT "customers_erased" CHECK (("status" = 'erased') = ("owner_id" is null) and ("status" = 'erased') = ("email" is null)
        and ("status" = 'erased') = ("name" = '')
        and ("status" <> 'erased' or "company" = '' and "address" is null
          and "phone" is null and "tax_id" = '' and "confirmed_tax_id" is null and "time_zone" is null
          and "payer_id" is null and "gateway" is null and not "marketing" and "last_login_at" is null
          and "receiving" ->> 'leitwegId' is null and "receiving" ->> 'reference' = ''
          and "receiving" ->> 'peppolId' is null));
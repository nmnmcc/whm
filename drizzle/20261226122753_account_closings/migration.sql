ALTER TYPE "daily_task" ADD VALUE 'close' BEFORE 'erase';--> statement-breakpoint
ALTER TABLE "customers" ADD COLUMN "closing" jsonb;--> statement-breakpoint
-- Those that have closed did so on the day that the log says, and nobody has said why unless it was their customer.
UPDATE "customers" SET "closing" = coalesce(
  (SELECT jsonb_build_object('closesOn', "created_at"::date, 'erasesOn', null, 'isMailed', true,
      'cause', CASE "actor" WHEN 'customer' THEN 'wish' ELSE 'other' END)
    FROM "activities"
    WHERE "customer_id" = "customers"."id" AND "activity" ->> '_tag' = 'AccountClosed'
    ORDER BY "id" DESC LIMIT 1),
  jsonb_build_object('closesOn', current_date, 'erasesOn', null, 'isMailed', true, 'cause', 'other')
) WHERE "status" = 'closed';--> statement-breakpoint
ALTER TABLE "customers" ADD CONSTRAINT "customers_closed" CHECK ("status" <> 'closed' or "closing" is not null);--> statement-breakpoint
ALTER TABLE "customers" DROP CONSTRAINT "customers_erased", ADD CONSTRAINT "customers_erased" CHECK (("status" = 'erased') = ("owner_id" is null) and ("status" = 'erased') = ("email" is null)
        and ("status" = 'erased') = ("name" = '')
        and ("status" <> 'erased' or "company" = '' and "address" is null and "closing" is null
          and "phone" is null and "tax_id" = '' and "confirmed_tax_id" is null and "time_zone" is null
          and "payer_id" is null and "gateway" is null and "marketing" = 'none' and "news_on" is null and "last_login_at" is null
          and "receiving" ->> 'leitwegId' is null and "receiving" ->> 'reference' = ''
          and "receiving" ->> 'peppolId' is null));
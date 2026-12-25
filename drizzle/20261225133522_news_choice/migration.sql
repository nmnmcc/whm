ALTER TABLE "customers" DROP CONSTRAINT "customers_erased";--> statement-breakpoint
ALTER TABLE "customers" ADD COLUMN "news_on" date;--> statement-breakpoint
ALTER TABLE "customers" ALTER COLUMN "marketing" SET DATA TYPE text USING case when "marketing" then 'all' else 'none' end;--> statement-breakpoint
ALTER TABLE "customers" ALTER COLUMN "marketing" SET DEFAULT 'none';--> statement-breakpoint
ALTER TABLE "follow_up_mails" ALTER COLUMN "sent_at" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "customers" ADD CONSTRAINT "customers_erased" CHECK (("status" = 'erased') = ("owner_id" is null) and ("status" = 'erased') = ("email" is null)
        and ("status" = 'erased') = ("name" = '')
        and ("status" <> 'erased' or "company" = '' and "address" is null
          and "phone" is null and "tax_id" = '' and "confirmed_tax_id" is null and "time_zone" is null
          and "payer_id" is null and "gateway" is null and "marketing" = 'none' and "news_on" is null and "last_login_at" is null
          and "receiving" ->> 'leitwegId' is null and "receiving" ->> 'reference' = ''
          and "receiving" ->> 'peppolId' is null));
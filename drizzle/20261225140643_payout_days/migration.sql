ALTER TABLE "payouts" ADD COLUMN "paid_on" date;--> statement-breakpoint
-- Until now they were noted on the day on which they were paid.
ALTER TABLE "payouts" ALTER COLUMN "paid_on" TYPE date USING "created_at"::date;--> statement-breakpoint
ALTER TABLE "payouts" ALTER COLUMN "paid_on" SET NOT NULL;

ALTER TABLE "pay_methods" ADD COLUMN "name" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "pay_methods" ADD COLUMN "address" jsonb;--> statement-breakpoint
ALTER TABLE "pay_methods" ALTER COLUMN "expires" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "pay_methods" ALTER COLUMN "expires" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "pay_methods" ADD CONSTRAINT "pay_methods_expires_month" CHECK ("expires" ~ '^[0-9]{4}-(0[1-9]|1[0-2])$');
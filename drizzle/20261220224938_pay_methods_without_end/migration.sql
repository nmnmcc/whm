-- A payment method without an end, such as a bank account, had an empty month. It has none now.
ALTER TABLE "pay_methods" ALTER COLUMN "expires" DROP NOT NULL;--> statement-breakpoint
UPDATE "pay_methods" SET "expires" = NULL WHERE "expires" = '';

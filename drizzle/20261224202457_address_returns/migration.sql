ALTER TYPE "token_purpose" ADD VALUE 'restore';--> statement-breakpoint
ALTER TABLE "tokens" ADD COLUMN "email" text;--> statement-breakpoint
ALTER TABLE "tokens" ADD COLUMN "used_at" timestamptz;--> statement-breakpoint
ALTER TABLE "tokens" ADD COLUMN "used_with" jsonb;--> statement-breakpoint
ALTER TABLE "tokens" ADD CONSTRAINT "tokens_used" CHECK (("used_at" is null) = ("used_with" is null));--> statement-breakpoint
DELETE FROM "tokens" WHERE "purpose" = 'verify';--> statement-breakpoint
ALTER TABLE "tokens" ADD CONSTRAINT "tokens_email" CHECK (("email" is not null) = ("purpose"::text in ('verify', 'restore')));
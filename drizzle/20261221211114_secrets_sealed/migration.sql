ALTER TABLE "pay_methods" DROP CONSTRAINT "pay_methods_customer_id_gateway_token_unique";--> statement-breakpoint
ALTER TABLE "pay_methods" ADD COLUMN "digest" bytea NOT NULL;--> statement-breakpoint
ALTER TABLE "failures" ADD COLUMN "task" jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "failures" ADD COLUMN "matter" jsonb;--> statement-breakpoint
ALTER TABLE "pay_methods" ALTER COLUMN "token" SET DATA TYPE bytea USING "token"::bytea;--> statement-breakpoint
ALTER TABLE "tickets" ALTER COLUMN "access_key" SET DATA TYPE bytea USING "access_key"::bytea;--> statement-breakpoint
ALTER TABLE "failures" ALTER COLUMN "job" SET DATA TYPE bytea USING "job"::bytea;--> statement-breakpoint
ALTER TABLE "ticket_aliases" ALTER COLUMN "access_key" SET DATA TYPE bytea USING "access_key"::bytea;--> statement-breakpoint
ALTER TABLE "pay_methods" ADD CONSTRAINT "pay_methods_customer_id_gateway_digest_unique" UNIQUE("customer_id","gateway","digest");
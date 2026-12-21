ALTER TABLE "pay_methods" DROP CONSTRAINT "pay_methods_customer_id_gateway_token_unique";--> statement-breakpoint
ALTER TABLE "pay_methods" ADD COLUMN "digest" bytea NOT NULL;--> statement-breakpoint
ALTER TABLE "ticket_aliases" ADD COLUMN "is_of_same" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "failures" ADD COLUMN "task" jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "failures" ADD COLUMN "matter" jsonb;--> statement-breakpoint
ALTER TABLE "ticket_aliases" DROP COLUMN "access_key";--> statement-breakpoint
ALTER TABLE "tickets" DROP COLUMN "access_key";--> statement-breakpoint
ALTER TABLE "pay_methods" ALTER COLUMN "token" SET DATA TYPE bytea USING "token"::bytea;--> statement-breakpoint
ALTER TABLE "failures" ALTER COLUMN "job" SET DATA TYPE bytea USING "job"::bytea;--> statement-breakpoint
ALTER TABLE "pay_methods" ADD CONSTRAINT "pay_methods_customer_id_gateway_digest_unique" UNIQUE("customer_id","gateway","digest");--> statement-breakpoint
ALTER TABLE "tickets" ADD CONSTRAINT "tickets_requester" CHECK (case when "customer_id" is null
        then num_nulls("guest_name", "guest_email") = 0 and num_nonnulls("contact_id", "service_id") = 0
        else num_nonnulls("guest_name", "guest_email") = 0 end);
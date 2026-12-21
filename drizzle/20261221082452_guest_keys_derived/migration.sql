ALTER TABLE "ticket_aliases" ADD COLUMN "is_of_same" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "ticket_aliases" DROP COLUMN "access_key";--> statement-breakpoint
ALTER TABLE "tickets" DROP COLUMN "access_key";--> statement-breakpoint
ALTER TABLE "tickets" ADD CONSTRAINT "tickets_requester" CHECK (case when "customer_id" is null
        then num_nulls("guest_name", "guest_email") = 0 and num_nonnulls("contact_id", "service_id") = 0
        else num_nonnulls("guest_name", "guest_email") = 0 end);
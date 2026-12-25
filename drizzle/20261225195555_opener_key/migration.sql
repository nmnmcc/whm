ALTER TABLE "tickets" ADD COLUMN "opener_key" bytea;--> statement-breakpoint
ALTER TABLE "tickets" DROP CONSTRAINT "tickets_requester", ADD CONSTRAINT "tickets_requester" CHECK (case when "customer_id" is null
        then num_nulls("guest_name", "guest_email", "access_key") = 0 and num_nonnulls("contact_id", "service_id") = 0
        else num_nonnulls("guest_name", "guest_email", "access_key", "opener_key", "access_ends_at") = 0 end);
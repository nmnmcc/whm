-- Whoever acts for a customer does so from the session in which they began it, and for no longer. Of those who do
-- already nobody knows where they began, so they begin anew.
DELETE FROM "sessions" WHERE "admin_id" IS NOT NULL AND "customer_id" IS NOT NULL AND "key_id" IS NULL;--> statement-breakpoint
ALTER TABLE "sessions" ADD COLUMN "from_id" uuid;--> statement-breakpoint
CREATE INDEX "sessions_from_id_index" ON "sessions" ("from_id");--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_from_id_sessions_id_fkey" FOREIGN KEY ("from_id") REFERENCES "sessions"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_acting" CHECK (case when "admin_id" is not null and "customer_id" is not null then num_nonnulls("key_id", "from_id") = 1 else "from_id" is null end);
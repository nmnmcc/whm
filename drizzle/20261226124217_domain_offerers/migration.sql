-- Who has made those that are there is not known.
DELETE FROM "domain_offers";--> statement-breakpoint
ALTER TABLE "domain_offers" ADD COLUMN "offerer_id" uuid NOT NULL;--> statement-breakpoint
ALTER TABLE "domain_offers" ADD CONSTRAINT "domain_offers_offerer_id_users_id_fkey" FOREIGN KEY ("offerer_id") REFERENCES "users"("id") ON DELETE CASCADE;
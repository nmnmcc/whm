-- The page of the network has let them be chosen for more than they could get.
UPDATE contacts SET copies = (SELECT coalesce(jsonb_agg(kind), '[]') FROM jsonb_array_elements(copies) kind WHERE kind <@ '["product", "domain", "support"]')
  WHERE rights ->> 'website' IS NOT NULL;--> statement-breakpoint
ALTER TABLE "contacts" ADD CONSTRAINT "contacts_copies_of_website" CHECK ("rights" ->> 'website' is null or "copies" <@ '["product", "domain", "support"]'::jsonb);
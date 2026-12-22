ALTER TABLE "domains" ADD COLUMN "ended_on" date;--> statement-breakpoint
ALTER TABLE "fields" ADD CONSTRAINT "fields_shown" CHECK (not ("on_invoice" or "origin") or "shape" ->> '_tag' <> 'Password');
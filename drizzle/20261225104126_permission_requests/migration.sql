ALTER TABLE "contacts" ADD COLUMN "grants" jsonb DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE "contacts" ADD COLUMN "request" jsonb;--> statement-breakpoint
ALTER TABLE "contacts" ADD CONSTRAINT "contacts_grants" CHECK ("user_id" is not null or ("grants" = '[]'::jsonb and "request" is null));
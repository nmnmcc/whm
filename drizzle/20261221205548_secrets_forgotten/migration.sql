-- What was kept as plain text cannot be sealed here, as the database does not have the key.
DELETE FROM "pay_methods";--> statement-breakpoint
DELETE FROM "failures";--> statement-breakpoint
-- PostgreSQL has no cast from JSON to bytes, which the next migration would use.
ALTER TABLE "failures" ALTER COLUMN "job" SET DATA TYPE bytea USING convert_to("job"::text, 'UTF8');--> statement-breakpoint
DO $$
BEGIN
  -- The queue makes its table itself, when wsctl starts for the first time.
  IF to_regclass('public.jobs') IS NOT NULL THEN
    EXECUTE 'DELETE FROM "jobs"';
  END IF;
END $$;--> statement-breakpoint
UPDATE "ticket_plans" SET "trouble" = '{"_tag": "Fault"}' WHERE "trouble" ->> '_tag' = 'Fault';--> statement-breakpoint
UPDATE "daily_entries" SET "trouble" = '{"_tag": "Fault"}' WHERE "trouble" ->> '_tag' = 'Fault';--> statement-breakpoint
-- The key of a ticket is a part of it, and nobody could get into one without.
DELETE FROM "tickets" WHERE "customer_id" IS NULL;--> statement-breakpoint
UPDATE "ticket_aliases" SET "access_key" = NULL;

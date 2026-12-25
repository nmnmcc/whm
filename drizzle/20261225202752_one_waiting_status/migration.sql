UPDATE "tickets" SET "status" = 'open' WHERE "status" = 'customer_reply';--> statement-breakpoint
UPDATE "ticket_plans" SET "status" = 'open' WHERE "status" = 'customer_reply';--> statement-breakpoint
UPDATE "ticket_rules" SET "status" = 'open' WHERE "status" = 'customer_reply';--> statement-breakpoint
UPDATE "ticket_rules" SET "conditions" = replace("conditions"::text, '"customer_reply"', '"open"')::jsonb WHERE "conditions"::text LIKE '%"customer_reply"%';--> statement-breakpoint
UPDATE "hooks" SET "conditions" = replace("conditions"::text, '"customer_reply"', '"open"')::jsonb WHERE "conditions"::text LIKE '%"customer_reply"%';--> statement-breakpoint
UPDATE "saved_views" SET "conditions" = replace("conditions"::text, '"customer_reply"', '"open"')::jsonb WHERE "conditions"::text LIKE '%"customer_reply"%';--> statement-breakpoint
DELETE FROM "ticket_statuses" WHERE "id" = 'customer_reply';--> statement-breakpoint
ALTER TYPE "project_meaning" ADD VALUE 'resting' BEFORE 'done';--> statement-breakpoint
ALTER TABLE "ticket_statuses" DROP CONSTRAINT "ticket_statuses_name", ADD CONSTRAINT "ticket_statuses_name" CHECK ("id" in ('open', 'answered', 'closed') or "name" <> '{}');--> statement-breakpoint
ALTER TABLE "ticket_statuses" DROP CONSTRAINT "ticket_statuses_meaning", ADD CONSTRAINT "ticket_statuses_meaning" CHECK (case "id"
        when 'open' then "meaning" = 'waiting'
        when 'answered' then "meaning" in ('resting', 'held')
        when 'closed' then "meaning" = 'done'
        else true end);
CREATE TYPE "ticket_meaning" AS ENUM('waiting', 'held', 'resting', 'done');--> statement-breakpoint
CREATE TABLE "ticket_statuses" (
	"id" text PRIMARY KEY DEFAULT uuidv7(),
	"name" jsonb NOT NULL,
	"hue" text,
	"meaning" "ticket_meaning" NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "ticket_statuses_name" CHECK ("id" in ('open', 'customer_reply', 'answered', 'closed') or "name" <> '{}'),
	CONSTRAINT "ticket_statuses_meaning" CHECK (case "id"
        when 'open' then "meaning" = 'waiting'
        when 'customer_reply' then "meaning" = 'waiting'
        when 'answered' then "meaning" in ('resting', 'held')
        when 'closed' then "meaning" = 'done'
        else true end)
);

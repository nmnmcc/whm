-- The text of a message is not changed any more, words are blacked out. The event has its name from that wherever one is kept.
UPDATE "activities" SET "activity" = jsonb_set("activity", '{_tag}', '"TicketRedacted"')
WHERE "activity" ->> '_tag' = 'TicketMessageEdited';
--> statement-breakpoint
UPDATE "hooks" SET "events" = replace("events"::text, '"TicketMessageEdited"', '"TicketRedacted"')::jsonb
WHERE "events" ? 'TicketMessageEdited';
--> statement-breakpoint
UPDATE "hook_deliveries" SET "event" = replace("event"::text, '"TicketMessageEdited"', '"TicketRedacted"')::jsonb
WHERE "event"::text LIKE '%"TicketMessageEdited"%';
--> statement-breakpoint
UPDATE "saved_views" SET "conditions" = replace("conditions"::text, '"TicketMessageEdited"', '"TicketRedacted"')::jsonb
WHERE "conditions"::text LIKE '%"TicketMessageEdited"%';

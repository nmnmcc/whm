UPDATE "ticket_plans"
SET "trouble" = jsonb_build_object('_tag', 'Fault')
WHERE "trouble" ->> '_tag' = 'Fault';--> statement-breakpoint
UPDATE "failures"
SET "trouble" = jsonb_build_object('_tag', 'Fault')
WHERE "trouble" ->> '_tag' = 'Fault';

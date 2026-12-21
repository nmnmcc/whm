ALTER TABLE "ticket_plans" ADD COLUMN "field_id" uuid;--> statement-breakpoint
ALTER TABLE "ticket_plans" ADD COLUMN "field_value" jsonb;--> statement-breakpoint
ALTER TABLE "ticket_rules" ADD COLUMN "field_id" uuid;--> statement-breakpoint
ALTER TABLE "ticket_rules" ADD COLUMN "field_value" jsonb;--> statement-breakpoint
CREATE INDEX "ticket_plans_field_id_index" ON "ticket_plans" ("field_id");--> statement-breakpoint
CREATE INDEX "ticket_rules_field_id_index" ON "ticket_rules" ("field_id");--> statement-breakpoint
ALTER TABLE "ticket_plans" ADD CONSTRAINT "ticket_plans_field_value" CHECK ("field_id" is null or "field_value" is not null);--> statement-breakpoint
ALTER TABLE "ticket_rules" ADD CONSTRAINT "ticket_rules_field_value" CHECK ("field_id" is null or "field_value" is not null);
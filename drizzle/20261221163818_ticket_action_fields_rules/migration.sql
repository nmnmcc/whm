-- Rules and plans name the custom field that they set. The schema cannot say
-- so, as the table of fields refers to tickets. A field that goes is set no
-- more, and what it was to be set to means nothing then.
ALTER TABLE ticket_rules ADD CONSTRAINT ticket_rules_field FOREIGN KEY (field_id) REFERENCES fields (id) ON DELETE SET NULL;
--> statement-breakpoint
ALTER TABLE ticket_plans ADD CONSTRAINT ticket_plans_field FOREIGN KEY (field_id) REFERENCES fields (id) ON DELETE SET NULL;

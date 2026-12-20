CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON ticket_statuses
  FOR EACH STATEMENT EXECUTE FUNCTION note_change();--> statement-breakpoint
-- wsctl gives these by itself, so they are there from the beginning. Its catalogs have the names.
INSERT INTO ticket_statuses (id, name, meaning, position) VALUES
  ('open', '{}', 'waiting', 0),
  ('customer_reply', '{}', 'waiting', 1),
  ('answered', '{}', 'resting', 2),
  ('closed', '{}', 'done', 5);--> statement-breakpoint
UPDATE tickets SET status = 'open' WHERE status IN ('on_hold', 'in_progress');

-- Deliveries and their steps note their changes, so that what is kept of an answer about them is given anew.
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON deliveries
  FOR EACH STATEMENT EXECUTE FUNCTION note_change();--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON delivery_steps
  FOR EACH STATEMENT EXECUTE FUNCTION note_change();

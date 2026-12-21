-- Notes note their changes, so that what is kept of an answer about them is given anew.
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON customer_notes
  FOR EACH STATEMENT EXECUTE FUNCTION note_change();--> statement-breakpoint
-- The one text that there was before becomes the first note. It stood above everything on the page of the
-- customer, so it stays in sight.
INSERT INTO customer_notes (customer_id, text, sticky) SELECT id, notes, true FROM customers WHERE btrim(notes) <> '';

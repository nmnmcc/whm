CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON signing_keys
  FOR EACH STATEMENT EXECUTE FUNCTION note_change();
--> statement-breakpoint
DELETE FROM settings WHERE key = 'signing_key';

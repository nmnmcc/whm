CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON let_ins FOR EACH STATEMENT EXECUTE FUNCTION note_change();
--> statement-breakpoint
UPDATE sessions SET is_by_link = confirmed_at IS NULL;

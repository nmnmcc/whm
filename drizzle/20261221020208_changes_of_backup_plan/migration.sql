-- The backup plan notes its changes as well.
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON backup_plan FOR EACH STATEMENT EXECUTE FUNCTION note_change();

-- Custom SQL migration file, put your code below! --
-- Kept answers that read what a plugin keeps end when it changes.
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON plugin_records
  FOR EACH STATEMENT EXECUTE FUNCTION note_change();

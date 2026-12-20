-- What is remembered of answers is forgotten when these change.
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON billables
    FOR EACH STATEMENT EXECUTE FUNCTION note_change();

-- Custom SQL migration file, put your code below! --
-- Disputes note their changes as well, so that kept answers about them end.
DO $$
DECLARE
    name text;
BEGIN
    FOR name IN SELECT tablename FROM pg_tables WHERE schemaname = current_schema() AND tablename <> 'changes' AND NOT EXISTS (
        SELECT FROM pg_trigger WHERE tgrelid = tablename::regclass AND tgfoid = 'note_change'::regproc
    ) LOOP
        EXECUTE format('CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON %I FOR EACH STATEMENT EXECUTE FUNCTION note_change()', name);
    END LOOP;
END $$;

-- Custom SQL migration file, put your code below! --
-- A table in another schema, such as one of a plugin, is noted with its schema, as a query that is not in that schema
-- names it so.
CREATE OR REPLACE FUNCTION note_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    INSERT INTO changes (relation) VALUES (
        CASE WHEN TG_TABLE_SCHEMA = current_schema() THEN TG_TABLE_NAME ELSE TG_TABLE_SCHEMA || '.' || TG_TABLE_NAME END
    ) ON CONFLICT DO NOTHING;
    RETURN NULL;
END $$;

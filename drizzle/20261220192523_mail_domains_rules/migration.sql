CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON mail_domains
    FOR EACH STATEMENT EXECUTE FUNCTION note_change();
--> statement-breakpoint
UPDATE settings
SET value = jsonb_set(value, '{registration}', CASE value ->> 'registration' WHEN 'true' THEN '"open"' ELSE '"closed"' END::jsonb)
WHERE jsonb_typeof(value -> 'registration') = 'boolean';

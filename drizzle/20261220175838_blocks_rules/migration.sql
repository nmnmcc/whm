CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON blocks
    FOR EACH STATEMENT EXECUTE FUNCTION note_change();
--> statement-breakpoint
-- Whoever may do everything is told about attacks, as they had no choice yet.
UPDATE admins SET notices = notices || '["security"]'
    FROM roles WHERE roles.id = admins.role_id AND roles.permissions ? 'all';

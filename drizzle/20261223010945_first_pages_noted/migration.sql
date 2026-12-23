CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON mentions
  FOR EACH STATEMENT EXECUTE FUNCTION note_change();
--> statement-breakpoint
-- The to-dos are a part of what is there for whoever looks.
UPDATE "admins" SET "overview" = replace("overview"::text, '"todos"', '"you"')::jsonb;

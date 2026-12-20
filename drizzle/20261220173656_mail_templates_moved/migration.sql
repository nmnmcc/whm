INSERT INTO mail_templates (message, drafts, disabled) SELECT message, drafts, disabled FROM email_templates;
--> statement-breakpoint
INSERT INTO mail_templates (id, name, topic, drafts) SELECT id, name, 'Service', drafts FROM welcome_templates;
--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON mail_templates FOR EACH STATEMENT EXECUTE FUNCTION note_change();
--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON template_files FOR EACH STATEMENT EXECUTE FUNCTION note_change();

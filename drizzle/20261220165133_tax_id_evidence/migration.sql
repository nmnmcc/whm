CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON tax_id_checks FOR EACH STATEMENT EXECUTE FUNCTION note_change();
--> statement-breakpoint
CREATE TRIGGER append_only BEFORE UPDATE ON tax_id_checks FOR EACH ROW EXECUTE FUNCTION refuse('tax_id_checks_append_only', 'the answers of tax authorities are only ever added');

CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON fields
  FOR EACH STATEMENT EXECUTE FUNCTION note_change();
--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON field_values
  FOR EACH STATEMENT EXECUTE FUNCTION note_change();
--> statement-breakpoint
-- Conditions on customers name custom fields as well.
CREATE OR REPLACE TRIGGER refer_in_conditions AFTER INSERT OR UPDATE OF conditions ON campaigns FOR EACH ROW
  EXECUTE FUNCTION refer_in_conditions('groups', 'customer_groups', 'products', 'products', 'servers', 'servers', 'addons', 'products', 'field', 'fields');
--> statement-breakpoint
CREATE OR REPLACE TRIGGER refer_in_conditions AFTER INSERT OR UPDATE OF conditions ON follow_ups FOR EACH ROW
  EXECUTE FUNCTION refer_in_conditions('groups', 'customer_groups', 'products', 'products', 'servers', 'servers', 'addons', 'products', 'field', 'fields');
--> statement-breakpoint
CREATE TRIGGER keep_named AFTER DELETE ON fields FOR EACH ROW EXECUTE FUNCTION keep_named('field');

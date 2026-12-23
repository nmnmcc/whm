CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON panels
  FOR EACH STATEMENT EXECUTE FUNCTION note_change();
--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON registrars
  FOR EACH STATEMENT EXECUTE FUNCTION note_change();
--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON gateways
  FOR EACH STATEMENT EXECUTE FUNCTION note_change();
--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON access_points
  FOR EACH STATEMENT EXECUTE FUNCTION note_change();
--> statement-breakpoint
-- The records name drivers already. Which plugin brings each of them, and which of them are gone, is found out right after.
INSERT INTO panels SELECT module, module FROM servers UNION SELECT module, module FROM products WHERE module IS NOT NULL;
--> statement-breakpoint
INSERT INTO registrars
SELECT registrar, registrar FROM tlds WHERE registrar IS NOT NULL
UNION SELECT registrar, registrar FROM domains WHERE registrar IS NOT NULL
UNION SELECT ordered_from, ordered_from FROM domains WHERE ordered_from IS NOT NULL;
--> statement-breakpoint
INSERT INTO gateways
SELECT gateway, gateway FROM customers WHERE gateway IS NOT NULL
UNION SELECT gateway, gateway FROM pay_methods
UNION SELECT gateway, gateway FROM ways
UNION SELECT gateway, gateway FROM invoices WHERE gateway IS NOT NULL
UNION SELECT gateway, gateway FROM services WHERE gateway IS NOT NULL
UNION SELECT gateway, gateway FROM domains WHERE gateway IS NOT NULL;
--> statement-breakpoint
INSERT INTO access_points SELECT DISTINCT access_point, access_point FROM deliveries WHERE access_point IS NOT NULL;

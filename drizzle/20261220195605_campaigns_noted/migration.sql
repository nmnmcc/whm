CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON campaigns
  FOR EACH STATEMENT EXECUTE FUNCTION note_change();
--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON campaign_recipients
  FOR EACH STATEMENT EXECUTE FUNCTION note_change();
--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON follow_ups
  FOR EACH STATEMENT EXECUTE FUNCTION note_change();
--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON follow_up_mails
  FOR EACH STATEMENT EXECUTE FUNCTION note_change();
--> statement-breakpoint
CREATE TRIGGER refer_in_conditions AFTER INSERT OR UPDATE OF conditions ON campaigns FOR EACH ROW
  EXECUTE FUNCTION refer_in_conditions('groups', 'customer_groups', 'products', 'products', 'servers', 'servers', 'addons', 'products');
--> statement-breakpoint
CREATE TRIGGER refer_in_conditions AFTER INSERT OR UPDATE OF conditions ON follow_ups FOR EACH ROW
  EXECUTE FUNCTION refer_in_conditions('groups', 'customer_groups', 'products', 'products', 'servers', 'servers', 'addons', 'products');
--> statement-breakpoint
-- A campaign that has begun does not ask any more.
CREATE OR REPLACE FUNCTION keep_named() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    named jsonpath := format('$.**.%I[*] ? (@ == "%s")', TG_ARGV[0], OLD.id);
BEGIN
    IF EXISTS (SELECT FROM hooks WHERE conditions @? named)
        OR EXISTS (SELECT FROM follow_ups WHERE conditions @? named)
        OR EXISTS (SELECT FROM campaigns WHERE status IN ('draft', 'scheduled') AND conditions @? named) THEN
        PERFORM violates('in_use', 'a condition names this');
    END IF;
    RETURN NULL;
END $$;
--> statement-breakpoint
CREATE TRIGGER keep_named AFTER DELETE ON servers FOR EACH ROW EXECUTE FUNCTION keep_named('servers');
--> statement-breakpoint
-- An add-on is a product that conditions name as such.
CREATE TRIGGER keep_named_addons AFTER DELETE ON products FOR EACH ROW EXECUTE FUNCTION keep_named('addons');

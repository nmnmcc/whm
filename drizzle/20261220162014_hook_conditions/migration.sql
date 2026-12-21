CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON hooks
    FOR EACH STATEMENT EXECUTE FUNCTION note_change();
--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON hook_deliveries
    FOR EACH STATEMENT EXECUTE FUNCTION note_change();
--> statement-breakpoint
-- Conditions name records by their IDs, at whatever depth. These two functions
-- do for them what a foreign key does for a column.
--
-- refer_in_conditions (key, table, …) has the IDs under each key be those of
-- records that are there.
CREATE FUNCTION refer_in_conditions() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    named uuid[];
    found integer;
BEGIN
    FOR i IN 0 .. TG_NARGS - 2 BY 2 LOOP
        named := ARRAY(SELECT DISTINCT (id #>> '{}')::uuid
            FROM jsonb_path_query(NEW.conditions, format('$.**.%I[*]', TG_ARGV[i])::jsonpath) id);
        EXECUTE format('SELECT FROM %I WHERE id = ANY ($1) FOR KEY SHARE', TG_ARGV[i + 1]) USING named;
        GET DIAGNOSTICS found = ROW_COUNT;
        IF found < cardinality(named) THEN
            RAISE EXCEPTION 'a condition names one of the % that does not exist', TG_ARGV[i]
                USING ERRCODE = 'foreign_key_violation';
        END IF;
    END LOOP;
    RETURN NULL;
END $$;
--> statement-breakpoint
CREATE TRIGGER refer_in_conditions AFTER INSERT OR UPDATE OF conditions ON hooks FOR EACH ROW
    EXECUTE FUNCTION refer_in_conditions('groups', 'customer_groups', 'departments', 'departments', 'products', 'products');
--> statement-breakpoint
-- keep_named (key) keeps a record that stands under a key of some conditions.
CREATE FUNCTION keep_named() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    named jsonpath := format('$.**.%I[*] ? (@ == "%s")', TG_ARGV[0], OLD.id);
BEGIN
    IF EXISTS (SELECT FROM hooks WHERE conditions @? named) THEN
        PERFORM violates('in_use', 'a condition names this');
    END IF;
    RETURN NULL;
END $$;
--> statement-breakpoint
CREATE TRIGGER keep_named AFTER DELETE ON customer_groups FOR EACH ROW EXECUTE FUNCTION keep_named('groups');
--> statement-breakpoint
CREATE TRIGGER keep_named AFTER DELETE ON departments FOR EACH ROW EXECUTE FUNCTION keep_named('departments');
--> statement-breakpoint
CREATE TRIGGER keep_named AFTER DELETE ON products FOR EACH ROW EXECUTE FUNCTION keep_named('products');

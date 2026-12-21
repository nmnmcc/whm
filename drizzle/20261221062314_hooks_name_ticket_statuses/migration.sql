-- Statuses of tickets are named by text, the others by UUIDs, so IDs are compared as text.
CREATE OR REPLACE FUNCTION refer_in_conditions() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    named text[];
    found integer;
BEGIN
    FOR i IN 0 .. TG_NARGS - 2 BY 2 LOOP
        named := ARRAY(SELECT DISTINCT id #>> '{}'
            FROM jsonb_path_query(NEW.conditions, format('$.**.%I[*]', TG_ARGV[i])::jsonpath) id);
        EXECUTE format('SELECT FROM %I WHERE id::text = ANY ($1) FOR KEY SHARE', TG_ARGV[i + 1]) USING named;
        GET DIAGNOSTICS found = ROW_COUNT;
        IF found < cardinality(named) THEN
            RAISE EXCEPTION 'a condition names one of the % that does not exist', TG_ARGV[i]
                USING ERRCODE = 'foreign_key_violation';
        END IF;
    END LOOP;
    RETURN NULL;
END $$;
--> statement-breakpoint
DROP TRIGGER refer_in_conditions ON hooks;
--> statement-breakpoint
CREATE TRIGGER refer_in_conditions AFTER INSERT OR UPDATE OF conditions ON hooks FOR EACH ROW
    EXECUTE FUNCTION refer_in_conditions('groups', 'customer_groups', 'departments', 'departments', 'products', 'products',
        'ticketStatuses', 'ticket_statuses');
--> statement-breakpoint
CREATE TRIGGER keep_named AFTER DELETE ON ticket_statuses FOR EACH ROW EXECUTE FUNCTION keep_named('ticketStatuses');

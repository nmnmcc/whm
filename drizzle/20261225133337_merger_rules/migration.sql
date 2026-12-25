-- Two accounts become one, and can be split again for some days. Until then the
-- one that went has no row among the customers, so nothing can belong to it.
-- What its row said is in `mergers`, and whose each record was in `merger_records`.
CREATE FUNCTION merged_is_gone() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF EXISTS (SELECT FROM mergers JOIN customers ON customers.id = mergers.former_id) THEN
        PERFORM violates('mergers_former_gone', 'an account that has become part of another one is no account');
    END IF;
    RETURN NULL;
END $$;
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER gone AFTER INSERT OR UPDATE ON mergers DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION merged_is_gone();
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER gone AFTER INSERT ON customers DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION merged_is_gone();
--> statement-breakpoint
-- A merger does not belong to its account as other records do: it is what
-- brings them there, and there is none any more when an account goes.
CREATE OR REPLACE FUNCTION account_columns() RETURNS TABLE (holder regclass, named name) LANGUAGE sql STABLE AS $$
    SELECT c.conrelid::regclass, a.attname
        FROM pg_constraint c
        JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
        JOIN pg_class t ON t.oid = c.conrelid
        WHERE c.contype = 'f' AND c.confrelid = 'customers'::regclass AND c.conparentid = 0
            AND c.conrelid <> 'mergers'::regclass
        -- What others add refers to what is here, and not the other way round, so it goes first.
        ORDER BY t.relnamespace = 'public'::regnamespace, t.relname, a.attname
$$;
--> statement-breakpoint
-- The books move from one account to another only while the two become one or
-- are split. What is left behind then is found by the references to the account
-- that goes, and by `accounts_apart` below.
DROP TRIGGER whole ON invoices;
--> statement-breakpoint
DROP TRIGGER whole ON transactions;
--> statement-breakpoint
DROP TRIGGER whole ON credit_entries;
--> statement-breakpoint
DROP TRIGGER whole ON tax_id_checks;
--> statement-breakpoint
DROP FUNCTION move_books_whole();
--> statement-breakpoint
CREATE FUNCTION move_books() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF NOT EXISTS (SELECT FROM mergers WHERE (customer_id, former_id) IN ((NEW.customer_id, OLD.customer_id), (OLD.customer_id, NEW.customer_id))) THEN
        PERFORM violates('books_move_whole', 'the books of an account move only as two accounts become one or are split');
    END IF;
    RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER move_books BEFORE UPDATE OF customer_id ON invoices FOR EACH ROW
    WHEN (NEW.customer_id <> OLD.customer_id) EXECUTE FUNCTION move_books();
--> statement-breakpoint
CREATE TRIGGER move_books BEFORE UPDATE OF customer_id ON transactions FOR EACH ROW
    WHEN (NEW.customer_id <> OLD.customer_id) EXECUTE FUNCTION move_books();
--> statement-breakpoint
CREATE TRIGGER move_books BEFORE UPDATE OF customer_id ON credit_entries FOR EACH ROW
    WHEN (NEW.customer_id <> OLD.customer_id) EXECUTE FUNCTION move_books();
--> statement-breakpoint
CREATE TRIGGER move_books BEFORE UPDATE OF customer_id ON tax_id_checks FOR EACH ROW
    WHEN (NEW.customer_id <> OLD.customer_id) EXECUTE FUNCTION move_books();
--> statement-breakpoint
-- Every column by which a record names another one that belongs to an account,
-- or that hangs on such a record: an item on its invoice, a file in the answer
-- in its ticket. `depth` is how far a table is from the account. The database
-- knows them, so a table that is added later is among them by itself. What an
-- affiliate earns names the records of other accounts by nature.
CREATE FUNCTION account_links() RETURNS TABLE (holder regclass, depth integer, named name, target regclass)
LANGUAGE sql STABLE AS $$
    WITH RECURSIVE keys AS (
        SELECT c.conrelid AS holder, a.attname AS named, c.confrelid AS target
            FROM pg_constraint c
            CROSS JOIN LATERAL unnest(c.conkey, c.confkey) AS pair (here, there)
            JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = pair.here AND a.atttypid = 'uuid'::regtype
            JOIN pg_attribute b ON b.attrelid = c.confrelid AND b.attnum = pair.there AND b.attname = 'id'
            WHERE c.contype = 'f' AND c.conparentid = 0 AND c.conrelid <> ALL (ARRAY[
                'customers', 'mergers', 'referrals', 'commissions']::regclass[])
        -- It names one invoice or several that are paid together, so the column refers to neither.
        UNION ALL SELECT 'conversions'::regclass, 'payable_id', 'invoices'::regclass
    ), owned AS (
        SELECT DISTINCT a.holder::oid AS holder, 0 AS depth FROM account_columns() AS a
        UNION
        SELECT keys.holder, owned.depth + 1 FROM owned JOIN keys ON keys.target = owned.holder WHERE owned.depth < 6
    ), nearest AS (
        SELECT owned.holder, min(owned.depth) AS depth FROM owned GROUP BY owned.holder
    )
    SELECT nearest.holder::regclass, nearest.depth, link.named, link.target::regclass
        FROM nearest
        LEFT JOIN (SELECT keys.* FROM keys JOIN nearest AS there ON there.holder = keys.target) AS link
            ON link.holder = nearest.holder
$$;
--> statement-breakpoint
-- What tells a row `t` of a table from the others of its account, as the text of
-- an expression: its primary key without the account, or all that it says.
CREATE FUNCTION key_in_account(relation regclass) RETURNS text LANGUAGE sql STABLE AS $$
    WITH accounts AS (SELECT a.named FROM account_columns() AS a WHERE a.holder = relation)
    SELECT coalesce(
        (SELECT 'jsonb_build_object(' || string_agg(format('%L, t.%I', a.attname, a.attname), ', ' ORDER BY a.attnum) || ')'
            FROM pg_constraint c
            JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY (c.conkey)
            WHERE c.contype = 'p' AND c.conrelid = relation AND a.attname NOT IN (SELECT named FROM accounts)),
        '(to_jsonb(t)' || coalesce((SELECT string_agg(format(' - %L', named), '') FROM accounts), '') || ')')
$$;
--> statement-breakpoint
-- The records of some accounts and all that hangs on them, each with the IDs
-- that it names. Only a record of an account itself has an owner.
CREATE FUNCTION belongings(accounts uuid[])
RETURNS TABLE (holder text, key jsonb, owner uuid, id uuid, links uuid[]) LANGUAGE plpgsql STABLE AS $$
DECLARE
    place record;
    said text;
    parts text[] := '{}';
    levels text[] := '{}';
    level integer := 0;
BEGIN
    FOR place IN
        -- The catalog is asked once, as that takes longer than all the rest.
        WITH every AS MATERIALIZED (SELECT * FROM account_links())
        SELECT l.holder, l.depth, key_in_account(l.holder) AS key,
                EXISTS (SELECT FROM pg_attribute a WHERE a.attrelid = l.holder AND a.attname = 'id'
                    AND a.atttypid = 'uuid'::regtype AND NOT a.attisdropped) AS has_id,
                coalesce(string_agg(format('t.%I', l.named), ', ' ORDER BY l.named) FILTER (WHERE l.named IS NOT NULL), '') AS links,
                array_agg(format('t.%I IN (SELECT id FROM level_%s)', l.named, there.depth)) FILTER (WHERE there.depth < l.depth) AS ways
            FROM every AS l
            LEFT JOIN (SELECT DISTINCT every.holder, every.depth FROM every) AS there ON there.holder = l.target
            GROUP BY l.holder, l.depth
            ORDER BY l.depth, l.holder::text
    LOOP
        IF place.depth > level THEN
            levels := levels || format('level_%s AS MATERIALIZED (%s)', level, array_to_string(parts, ' UNION '));
            level := place.depth;
            parts := '{}';
        END IF;
        said := format('SELECT %L::text AS holder, %s AS key, %%s AS owner, %s AS id, array_remove(ARRAY[%s]::uuid[], NULL) AS links FROM %s AS t WHERE %%s',
            place.holder::text, replace(place.key, '%', '%%'), CASE WHEN place.has_id THEN 't.id' ELSE 'NULL::uuid' END,
            place.links, place.holder);
        IF place.depth = 0 THEN
            parts := parts || ARRAY(SELECT format(said, format('t.%I', a.named), format('t.%I = ANY ($1)', a.named))
                FROM account_columns() AS a WHERE a.holder = place.holder);
        ELSE
            parts := parts || ARRAY(SELECT format(said, 'NULL::uuid', way) FROM unnest(place.ways) AS way);
        END IF;
    END LOOP;
    levels := levels || format('level_%s AS MATERIALIZED (%s)', level, array_to_string(parts, ' UNION '));
    RETURN QUERY EXECUTE 'WITH ' || array_to_string(levels, ', ')
        || (SELECT string_agg(format(' SELECT * FROM level_%s', each), ' UNION ALL') FROM generate_series(0, level) AS each)
        USING accounts;
END $$;
--> statement-breakpoint
-- On which sides the records of some accounts are. `whose` says so of some of
-- them, by their IDs. All others have the side of what they name, and of what
-- names them, and that goes on from one to the next until it comes to one whose
-- side is known. What names both sides already as two accounts became one does
-- not count, and neither do those `without` a side.
CREATE FUNCTION sided(accounts uuid[], whose jsonb, merger uuid, without uuid[])
RETURNS TABLE (holder text, key jsonb, owner uuid, id uuid, links uuid[], sides text[]) LANGUAGE sql STABLE AS $$
    WITH RECURSIVE found AS MATERIALIZED (
        SELECT row_number() OVER () AS n, b.* FROM belongings(accounts) AS b
    ), named AS MATERIALIZED (
        SELECT found.n, each.id FROM found
            CROSS JOIN LATERAL unnest(CASE
                WHEN EXISTS (SELECT FROM merger_records r WHERE r.merger_id = merger AND r.kind = 'between'
                    AND r.holder = found.holder AND r.key = found.key)
                THEN CASE WHEN found.owner IS NULL THEN '{}' ELSE ARRAY[found.id] END
                ELSE found.links || found.id END) AS each (id)
            WHERE each.id IS NOT NULL AND each.id <> ALL (without)
    ), known AS MATERIALIZED (
        SELECT each.key::uuid AS id, each.value AS side FROM jsonb_each_text(whose) AS each
    ), spread AS (
        SELECT known.id, known.side FROM known
        UNION
        SELECT other.id, spread.side FROM spread
            JOIN named AS one ON one.id = spread.id
            JOIN named AS other ON other.n = one.n
            WHERE NOT EXISTS (SELECT FROM known WHERE known.id = other.id)
    )
    SELECT found.holder, found.key, found.owner, found.id, found.links, coalesce(told.sides, '{}')
        FROM found
        LEFT JOIN (SELECT named.n, array_agg(DISTINCT spread.side) AS sides
            FROM named JOIN spread ON spread.id = named.id GROUP BY named.n) AS told ON told.n = found.n
$$;
--> statement-breakpoint
-- What names records of two accounts at once.
CREATE FUNCTION crossings(one uuid, other uuid, merger uuid) RETURNS TABLE (holder text, key jsonb) LANGUAGE sql STABLE AS $$
    SELECT DISTINCT s.holder, s.key FROM sided(ARRAY[one, other],
            (SELECT coalesce(jsonb_object_agg(b.id, b.owner), '{}') FROM belongings(ARRAY[one, other]) AS b
                WHERE b.id IS NOT NULL AND b.owner IS NOT NULL),
            merger, '{}') AS s
        WHERE cardinality(s.sides) > 1
$$;
--> statement-breakpoint
-- Two accounts that are split share nothing that they did not share before.
CREATE FUNCTION accounts_apart() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF EXISTS (SELECT FROM customers WHERE id = OLD.former_id) AND (
            EXISTS (SELECT FROM crossings(OLD.customer_id, OLD.former_id, OLD.id))
            OR EXISTS (SELECT FROM customers c JOIN contacts ON contacts.id = c.payer_id
                WHERE c.id IN (OLD.customer_id, OLD.former_id) AND contacts.customer_id <> c.id)) THEN
        PERFORM violates('mergers_apart', 'two accounts that are split name no records of each other');
    END IF;
    RETURN OLD;
END $$;
--> statement-breakpoint
CREATE TRIGGER apart BEFORE DELETE ON mergers FOR EACH ROW EXECUTE FUNCTION accounts_apart();
--> statement-breakpoint
-- Writes down whose the records of both accounts are, before they become one.
CREATE FUNCTION note_records(merger uuid, account uuid, whose merged_record_kind) RETURNS void LANGUAGE plpgsql AS $$
DECLARE
    place record;
BEGIN
    FOR place IN SELECT * FROM account_columns() LOOP
        EXECUTE format('INSERT INTO merger_records (merger_id, holder, key, kind) SELECT $1, %L, %s, $3 FROM %s AS t
            WHERE t.%I = $2 ON CONFLICT DO NOTHING', place.holder::text, key_in_account(place.holder), place.holder, place.named)
            USING merger, account, whose;
    END LOOP;
END $$;
--> statement-breakpoint
-- Has all that names a record name another one in its place, or none, and
-- writes down what it named. What has no meaning without that record is not
-- among it, and neither is an account, which is written down as a whole.
CREATE FUNCTION pass_on(merger uuid, relation regclass, gone uuid, heir uuid) RETURNS void LANGUAGE plpgsql AS $$
DECLARE
    place record;
BEGIN
    FOR place IN
        SELECT c.conrelid::regclass AS holder, a.attname AS named
            FROM pg_constraint c
            JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
            WHERE c.contype = 'f' AND c.confrelid = relation AND c.confdeltype = 'n' AND c.conparentid = 0
                AND c.conrelid <> 'customers'::regclass
    LOOP
        EXECUTE format('INSERT INTO merger_records (merger_id, holder, key, kind, row)
            SELECT $1, %1$L, %2$s, ''changed'', jsonb_build_object(''was'', jsonb_build_object(%3$L, $2), ''became'', jsonb_build_object(%3$L, $3))
                FROM %1$s AS t WHERE t.%3$I = $2',
            place.holder::text, key_in_account(place.holder), place.named) USING merger, gone, heir;
        EXECUTE format('UPDATE %s SET %2$I = $2 WHERE %2$I = $1', place.holder, place.named) USING gone, heir;
    END LOOP;
END $$;
--> statement-breakpoint
-- Takes out of their tables those records of the account that goes which an
-- account can have only once, and the other one has already: a payment method,
-- a line in the list of the daily work, or what a plugin counts. The unique
-- indexes say which these are, so that a table that is added later has room too.
CREATE FUNCTION make_way(merger uuid, merged uuid, remaining uuid) RETURNS void LANGUAGE plpgsql AS $$
DECLARE
    place record;
    rows text;
BEGIN
    FOR place IN
        SELECT a.holder, a.named, i.indnullsnotdistinct AS is_strict, pg_get_expr(i.indpred, i.indrelid) AS condition,
                ARRAY(SELECT pg_get_indexdef(i.indexrelid, n, true) FROM generate_series(1, i.indnkeyatts) AS n
                    WHERE pg_get_indexdef(i.indexrelid, n, true) <> quote_ident(a.named)) AS parts
            FROM account_columns() AS a
            JOIN pg_index i ON i.indrelid = a.holder AND i.indisunique
            WHERE EXISTS (SELECT FROM generate_series(1, i.indnkeyatts) AS n
                WHERE pg_get_indexdef(i.indexrelid, n, true) = quote_ident(a.named))
    LOOP
        rows := format('(SELECT ctid AS place%s FROM %s WHERE %I = %%s AND (%s))',
            (SELECT coalesce(string_agg(format(', (%s) AS part_%s', replace(part, '%', '%%'), n), ''), '')
                FROM unnest(place.parts) WITH ORDINALITY AS each (part, n)),
            place.holder, place.named, coalesce(replace(place.condition, '%', '%%'), 'true'));
        EXECUTE format('WITH gone AS (DELETE FROM %s AS t WHERE ctid IN (SELECT one.place FROM %s AS one JOIN %s AS other ON %s) RETURNING t.*)
            INSERT INTO merger_records (merger_id, holder, key, kind, row) SELECT $1, %L, %s, ''aside'', to_jsonb(t) FROM gone AS t',
            place.holder, format(rows, '$2'), format(rows, '$3'),
            (SELECT coalesce(string_agg(format('one.part_%1$s %2$s other.part_%1$s', n,
                    CASE WHEN place.is_strict THEN 'IS NOT DISTINCT FROM' ELSE '=' END), ' AND '), 'true')
                FROM generate_subscripts(place.parts, 1) AS n),
            place.holder::text, key_in_account(place.holder))
            USING merger, merged, remaining;
    END LOOP;
END $$;
--> statement-breakpoint
-- Whose the records of an account are that has taken in another one: 'own',
-- 'moved', or both if there is no telling them apart any more. What is new and
-- names nothing of either has no side. A contact is only a person, who may have
-- to do with both, but a ticket of the other account's people is that one's.
CREATE FUNCTION merged_sides(merger uuid) RETURNS TABLE (holder text, key jsonb, owner uuid, id uuid, links uuid[], sides text[])
LANGUAGE sql STABLE AS $$
    WITH taken AS (SELECT * FROM mergers WHERE mergers.id = merger),
    noted AS MATERIALIZED (SELECT r.holder, r.key, r.kind::text AS side FROM merger_records r
        WHERE r.merger_id = merger AND r.kind IN ('own', 'moved')),
    theirs AS (SELECT r.key ->> 'id' AS id FROM merger_records r
        WHERE r.merger_id = merger AND r.holder = 'contacts' AND r.kind IN ('moved', 'made'))
    SELECT s.holder, s.key, s.owner, s.id, s.links, CASE
            WHEN cardinality(s.sides) > 1 THEN s.sides
            WHEN noted.side IS NOT NULL THEN ARRAY[noted.side]
            WHEN s.sides = '{}' AND s.holder = 'tickets'
                AND EXISTS (SELECT FROM tickets t JOIN theirs ON theirs.id = t.contact_id::text WHERE t.id = s.id) THEN '{moved}'
            ELSE s.sides END
        FROM taken CROSS JOIN LATERAL sided(ARRAY[taken.customer_id],
            (SELECT coalesce(jsonb_object_agg(noted.key ->> 'id', noted.side), '{}') FROM noted
                WHERE noted.key ? 'id' AND noted.holder <> 'contacts'),
            merger, ARRAY(SELECT contacts.id FROM contacts WHERE contacts.customer_id = taken.customer_id)) AS s
        LEFT JOIN noted ON noted.holder = s.holder AND noted.key = s.key
$$;
--> statement-breakpoint
-- A record for which two accounts cannot be split any more, if there is one: it
-- names records of both, or credit of the one has paid it for the other. Those
-- that are new come before what was there already.
CREATE FUNCTION split_hindrance(merger uuid) RETURNS TABLE (kind text, id uuid) LANGUAGE sql STABLE AS $$
    WITH s AS MATERIALIZED (SELECT * FROM merged_sides(merger)),
    kinds (holder, kind, place) AS (VALUES ('invoices', 'Invoice', 1), ('transactions', 'Payment', 2), ('orders', 'Order', 3),
        ('quotes', 'Quote', 4), ('services', 'Service', 5), ('domains', 'Domain', 6), ('projects', 'Project', 7), ('tickets', 'Ticket', 8)),
    mixed AS (SELECT s.id || s.links AS ids FROM s WHERE cardinality(s.sides) > 1),
    entries AS (SELECT e.id, e.amount, e.invoice_id, s.sides = '{moved}' AS is_moved
        FROM s JOIN credit_entries e ON e.id = s.id WHERE s.holder = 'credit_entries'),
    short AS (SELECT entries.is_moved FROM entries GROUP BY entries.is_moved HAVING sum(entries.amount) < 0),
    reasons AS (
        SELECT each.id FROM mixed CROSS JOIN LATERAL unnest(mixed.ids) AS each (id)
        UNION ALL
        (SELECT entries.invoice_id FROM entries JOIN short USING (is_moved)
            WHERE entries.amount < 0 AND entries.invoice_id IS NOT NULL ORDER BY entries.id DESC LIMIT 1)
    ), named AS (
        SELECT kinds.kind, s.id, kinds.place, NOT EXISTS (SELECT FROM merger_records r WHERE r.merger_id = merger
                AND r.kind IN ('own', 'moved') AND r.holder = s.holder AND r.key = s.key) AS is_new
            FROM reasons JOIN s ON s.id = reasons.id JOIN kinds ON kinds.holder = s.holder
        UNION ALL
        -- There are records that have no page.
        SELECT NULL, NULL, 9, false WHERE EXISTS (SELECT FROM mixed) OR EXISTS (SELECT FROM short)
    )
    SELECT named.kind, named.id FROM named ORDER BY named.is_new DESC, named.place, named.id DESC LIMIT 1
$$;
--> statement-breakpoint
-- Puts a row back into its table, unless there is another one in its place, or
-- what it names is gone since.
CREATE FUNCTION put_back(relation regclass, was jsonb) RETURNS void LANGUAGE plpgsql AS $$
DECLARE
    names text;
BEGIN
    SELECT string_agg(format('%I', a.attname), ', ' ORDER BY a.attnum) INTO names FROM pg_attribute a
        WHERE a.attrelid = relation AND a.attnum > 0 AND NOT a.attisdropped AND a.attgenerated = '';
    EXECUTE format('INSERT INTO %1$s (%2$s) SELECT %2$s FROM jsonb_populate_record(NULL::%1$s, $1) ON CONFLICT DO NOTHING',
        relation, names) USING was;
EXCEPTION WHEN foreign_key_violation THEN
    NULL;
END $$;
--> statement-breakpoint
-- Has a row say again what it said before, where nobody has changed that since.
CREATE FUNCTION change_back(relation regclass, which jsonb, change jsonb) RETURNS void LANGUAGE plpgsql AS $$
DECLARE
    sets text;
BEGIN
    SELECT string_agg(format('%1$I = CASE WHEN to_jsonb(t) -> %1$L = $1 -> ''became'' -> %1$L THEN was.%1$I ELSE t.%1$I END', name), ', ')
        INTO sets FROM jsonb_object_keys(change -> 'was') AS name;
    EXECUTE format('UPDATE %1$s AS t SET %2$s FROM jsonb_populate_record(NULL::%1$s, $1 -> ''was'') AS was WHERE %3$s = $2',
        relation, sets, key_in_account(relation)) USING change, which;
EXCEPTION WHEN foreign_key_violation THEN
    NULL;
END $$;
--> statement-breakpoint
-- Has what names a contact of one of two accounts, and belongs to the other one,
-- name the same person there, or its owner if there is none.
CREATE FUNCTION settle_contacts(one uuid, other uuid) RETURNS void LANGUAGE plpgsql AS $$
DECLARE
    place record;
BEGIN
    FOR place IN
        SELECT l.holder, l.named, l.depth, above.named AS above, above.target
            FROM account_links() AS l
            LEFT JOIN LATERAL (SELECT a.named, a.target FROM account_links() AS a
                WHERE a.holder = l.holder AND l.depth > 0 AND a.target <> 'contacts'::regclass
                    AND a.target IN (SELECT c.holder FROM account_columns() AS c)
                ORDER BY a.named LIMIT 1) AS above ON true
            WHERE l.target = 'contacts'::regclass AND (l.depth = 0 OR above.named IS NOT NULL)
    LOOP
        EXECUTE format('UPDATE %1$s AS t SET %2$I = (SELECT c.id FROM contacts c
                WHERE c.customer_id = %3$s.customer_id AND (c.user_id = who.user_id OR c.email = who.email) LIMIT 1)
            FROM contacts AS who %4$s
            WHERE who.id = t.%2$I %5$s AND who.customer_id <> %3$s.customer_id
                AND who.customer_id IN ($1, $2) AND %3$s.customer_id IN ($1, $2)',
            place.holder, place.named, CASE WHEN place.above IS NULL THEN 't' ELSE 'above' END,
            CASE WHEN place.above IS NULL THEN '' ELSE format(', %s AS above', place.target) END,
            CASE WHEN place.above IS NULL THEN '' ELSE format('AND above.id = t.%I', place.above) END)
            USING one, other;
    END LOOP;
END $$;
--> statement-breakpoint
-- Has the account be there again that has become part of another one, with
-- nothing in it yet. Its credit follows its entries, and its contacts come after it.
CREATE FUNCTION bring_back(merger uuid) RETURNS void LANGUAGE plpgsql AS $$
DECLARE
    was jsonb;
    place record;
    is_there boolean;
BEGIN
    SELECT former || '{"credit": 0, "payer_id": null}' INTO STRICT was FROM mergers WHERE id = merger;
    -- What was deleted since is named no more, as in every other row.
    FOR place IN
        SELECT a.attname, c.confrelid::regclass AS target, b.attname AS there
            FROM pg_constraint c
            JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
            JOIN pg_attribute b ON b.attrelid = c.confrelid AND b.attnum = c.confkey[1]
            WHERE c.contype = 'f' AND c.conrelid = 'customers'::regclass
    LOOP
        EXECUTE format('SELECT EXISTS (SELECT FROM %s WHERE %I::text = $1)', place.target, place.there)
            INTO is_there USING was ->> place.attname;
        IF NOT is_there THEN
            was := was || jsonb_build_object(place.attname, NULL);
        END IF;
    END LOOP;
    INSERT INTO customers SELECT * FROM jsonb_populate_record(NULL::customers, was);
END $$;
--> statement-breakpoint
-- Has the account that went be there for a moment, with what plugins keep in
-- tables of their own and has no room beside that of the other one. They put
-- the two together themselves, as nobody else knows what they mean.
CREATE FUNCTION show_former(merger uuid) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
    PERFORM bring_back(merger);
    PERFORM put_back(there.oid::regclass, r.row) FROM merger_records r
        JOIN pg_class there ON there.oid = to_regclass(r.holder) AND there.relnamespace <> 'public'::regnamespace
        WHERE r.merger_id = merger AND r.kind = 'aside';
END $$;
--> statement-breakpoint
-- Makes two accounts of one again. What is new since goes with what it names.
-- What names records of both is refused before, and by `accounts_apart`.
-- Answers with the IDs of all that is in the account that is there again.
CREATE FUNCTION split_account(merger uuid) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE
    taken mergers;
    theirs jsonb;
    place record;
BEGIN
    SELECT * INTO STRICT taken FROM mergers WHERE id = merger;
    WITH s AS MATERIALIZED (
        SELECT * FROM merged_sides(merger) WHERE sides IN ('{own}', '{moved}')
    ), noted AS (
        INSERT INTO merger_records (merger_id, holder, key, kind)
            SELECT DISTINCT merger, s.holder, s.key, s.sides[1]::merged_record_kind FROM s WHERE s.owner IS NOT NULL
            ON CONFLICT DO NOTHING
    )
    SELECT coalesce(jsonb_object_agg(each.id, true), '{}') INTO theirs FROM (
        SELECT s.id::text AS id FROM s WHERE s.sides = '{moved}' AND s.id IS NOT NULL
        UNION SELECT r.key ->> 'id' FROM merger_records r WHERE r.merger_id = merger AND r.kind = 'moved' AND r.key ? 'id'
        UNION SELECT r.key ->> 'job_id' FROM merger_records r WHERE r.merger_id = merger AND r.kind = 'moved' AND r.key ? 'job_id'
    ) AS each;
    -- An entry of a log refers to nothing, but it says what it is about.
    FOR place IN SELECT * FROM account_columns() LOOP
        EXECUTE format('INSERT INTO merger_records (merger_id, holder, key, kind)
            SELECT DISTINCT $1, $2, %1$s, ''moved''::merged_record_kind FROM %2$s AS t
                WHERE t.%3$I = $3 AND mentions(to_jsonb(t), $4) AND NOT EXISTS (SELECT FROM merger_records r
                    WHERE r.merger_id = $1 AND r.holder = $2 AND r.kind IN (''own'', ''moved'') AND r.key = %1$s)
            ON CONFLICT DO NOTHING', key_in_account(place.holder), place.holder, place.named)
            USING merger, place.holder::text, taken.customer_id, theirs;
    END LOOP;
    PERFORM bring_back(merger);
    FOR place IN SELECT * FROM account_columns() LOOP
        EXECUTE format('UPDATE %1$s AS t SET %2$I = $2 WHERE t.%2$I = $1 AND %3$s IN
            (SELECT key FROM merger_records WHERE merger_id = $3 AND kind = ''moved'' AND holder = $4)',
            place.holder, place.named, key_in_account(place.holder))
            USING taken.customer_id, taken.former_id, merger, place.holder::text;
    END LOOP;
    -- Others may refer to people, so they come first.
    PERFORM put_back(to_regclass(r.holder), r.row) FROM (SELECT * FROM merger_records
        WHERE merger_id = merger AND kind = 'aside' AND to_regclass(holder) IS NOT NULL
        ORDER BY holder <> 'contacts', holder <> 'affiliates') AS r;
    PERFORM change_back(r.holder::regclass, r.key, r.row) FROM merger_records AS r WHERE r.merger_id = merger AND r.kind = 'changed';
    PERFORM settle_contacts(taken.customer_id, taken.former_id);
    FOR place IN SELECT r.holder::regclass AS holder, r.key FROM merger_records r WHERE r.merger_id = merger AND r.kind = 'made' LOOP
        EXECUTE format('DELETE FROM %s AS t WHERE %s = $1', place.holder, key_in_account(place.holder)) USING place.key;
    END LOOP;
    -- To whom invoices are written is one of its own again, or nobody else.
    UPDATE customers SET payer_id = (SELECT contacts.id FROM contacts WHERE contacts.customer_id = customers.id
            AND contacts.id::text = CASE WHEN customers.id = taken.former_id THEN taken.former ->> 'payer_id' ELSE payer_id::text END)
        WHERE id IN (taken.customer_id, taken.former_id);
    DELETE FROM mergers WHERE id = merger;
    RETURN theirs;
END $$;

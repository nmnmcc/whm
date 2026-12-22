-- An erased account keeps what the books refer to. Everything else of it goes,
-- whether it has ended or not and whatever invoice names it, as nothing that
-- tells of its customer may stay.
CREATE FUNCTION is_erased(account uuid) RETURNS boolean LANGUAGE sql STABLE AS $$
    SELECT EXISTS (SELECT FROM customers WHERE id = account AND status = 'erased')
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION keep_record() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    named boolean;
BEGIN
    IF is_erased(OLD.customer_id) THEN
        RETURN OLD;
    END IF;
    IF TG_TABLE_NAME = 'services' THEN
        SELECT EXISTS (SELECT FROM invoice_items i JOIN invoices v ON v.id = i.invoice_id
            WHERE v.status IN ('draft', 'unpaid', 'paid') AND i.standing = 'billed'
                AND (i.service_id = OLD.id OR i.upgrade_id IN (SELECT id FROM upgrades WHERE service_id = OLD.id))) INTO named;
    ELSE
        SELECT EXISTS (SELECT FROM invoice_items i JOIN invoices v ON v.id = i.invoice_id
            WHERE v.status IN ('draft', 'unpaid', 'paid') AND i.standing = 'billed'
                AND (i.domain_id = OLD.id OR i.domain_extra_id IN (SELECT id FROM domain_extras WHERE domain_id = OLD.id)))
            INTO named;
    END IF;
    IF named OR OLD.status::text NOT IN ('terminated', 'cancelled', 'expired', 'transferred_away', 'fraud') THEN
        PERFORM violates('record_needed', 'the record has not ended, or an invoice names it');
    END IF;
    RETURN OLD;
END $$;
--> statement-breakpoint
CREATE FUNCTION keep_order() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF NOT is_erased(OLD.customer_id) THEN
        PERFORM violates('order_not_withdrawn', 'only an order that was withdrawn is deleted');
    END IF;
    RETURN OLD;
END $$;
--> statement-breakpoint
DROP TRIGGER stays ON orders;
--> statement-breakpoint
CREATE TRIGGER stays BEFORE DELETE ON orders FOR EACH ROW WHEN (OLD.status NOT IN ('cancelled', 'fraud'))
    EXECUTE FUNCTION keep_order();
--> statement-breakpoint
-- When two accounts become one, the books of the one that goes are those of
-- the other from then on. They move whole, as nothing of the one that goes is
-- left when the transaction ends, and only to an account of the same currency.
-- What they say does not change.
CREATE FUNCTION move_to_account() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF (SELECT currency FROM customers WHERE id = NEW.customer_id)
            IS DISTINCT FROM (SELECT currency FROM customers WHERE id = OLD.customer_id) THEN
        PERFORM violates('accounts_currency_differs', 'what moves to another account is in the currency of both');
    END IF;
    RETURN NEW;
END $$;
--> statement-breakpoint
CREATE FUNCTION move_books_whole() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF EXISTS (SELECT FROM customers WHERE id = OLD.customer_id) THEN
        PERFORM violates('books_move_whole', 'the books of an account move only with all of it');
    END IF;
    RETURN NULL;
END $$;
--> statement-breakpoint
CREATE TRIGGER move BEFORE UPDATE OF customer_id ON invoices FOR EACH ROW
    WHEN (NEW.customer_id <> OLD.customer_id) EXECUTE FUNCTION move_to_account();
--> statement-breakpoint
CREATE TRIGGER move BEFORE UPDATE OF customer_id ON transactions FOR EACH ROW
    WHEN (NEW.customer_id <> OLD.customer_id) EXECUTE FUNCTION move_to_account();
--> statement-breakpoint
CREATE TRIGGER move BEFORE UPDATE OF customer_id ON credit_entries FOR EACH ROW
    WHEN (NEW.customer_id <> OLD.customer_id) EXECUTE FUNCTION move_to_account();
--> statement-breakpoint
CREATE TRIGGER move BEFORE UPDATE OF customer_id ON services FOR EACH ROW
    WHEN (NEW.customer_id <> OLD.customer_id) EXECUTE FUNCTION move_to_account();
--> statement-breakpoint
CREATE TRIGGER move BEFORE UPDATE OF customer_id ON domains FOR EACH ROW
    WHEN (NEW.customer_id <> OLD.customer_id) EXECUTE FUNCTION move_to_account();
--> statement-breakpoint
CREATE TRIGGER move BEFORE UPDATE OF customer_id ON orders FOR EACH ROW
    WHEN (NEW.customer_id <> OLD.customer_id) EXECUTE FUNCTION move_to_account();
--> statement-breakpoint
CREATE TRIGGER move BEFORE UPDATE OF customer_id ON quotes FOR EACH ROW
    WHEN (NEW.customer_id <> OLD.customer_id) EXECUTE FUNCTION move_to_account();
--> statement-breakpoint
CREATE TRIGGER move BEFORE UPDATE OF customer_id ON billables FOR EACH ROW
    WHEN (NEW.customer_id <> OLD.customer_id) EXECUTE FUNCTION move_to_account();
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER whole AFTER UPDATE OF customer_id ON invoices DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW WHEN (NEW.customer_id <> OLD.customer_id) EXECUTE FUNCTION move_books_whole();
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER whole AFTER UPDATE OF customer_id ON transactions DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW WHEN (NEW.customer_id <> OLD.customer_id) EXECUTE FUNCTION move_books_whole();
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER whole AFTER UPDATE OF customer_id ON credit_entries DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW WHEN (NEW.customer_id <> OLD.customer_id) EXECUTE FUNCTION move_books_whole();
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER whole AFTER UPDATE OF customer_id ON tax_id_checks DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW WHEN (NEW.customer_id <> OLD.customer_id) EXECUTE FUNCTION move_books_whole();
--> statement-breakpoint
CREATE OR REPLACE FUNCTION change_invoice() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    moving CONSTANT text[] := '{customer_id,status,hold,due_on,paid_on,adjusted,paid,credit,gateway,replaced_by_id,reminders_sent,charges_tried,late_fee_added,is_final,payable}';
BEGIN
    IF NEW.status <> OLD.status AND (OLD.status, NEW.status) NOT IN (('draft', 'unpaid'), ('draft', 'cancelled'),
            ('unpaid', 'paid'), ('unpaid', 'cancelled'), ('paid', 'unpaid'), ('paid', 'refunded')) THEN
        PERFORM violates('invoices_transition', format('an invoice that is %s cannot become %s', OLD.status, NEW.status));
    END IF;
    IF OLD.proforma IS NOT NULL AND NEW.proforma IS DISTINCT FROM OLD.proforma THEN
        PERFORM violates('invoices_number_final', 'a proforma keeps its number');
    END IF;
    IF (OLD.is_final OR OLD.status NOT IN ('draft', 'unpaid')) AND to_jsonb(NEW) - moving IS DISTINCT FROM to_jsonb(OLD) - moving THEN
        PERFORM violates('invoices_final', 'what an invoice says cannot change once it is issued');
    END IF;
    RETURN NEW;
END $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION change_transaction() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    moving text[] := CASE WHEN OLD.admin_id IS NULL THEN '{customer_id,note,is_struck}'
        ELSE '{customer_id,note,is_struck,paid_on,gateway,reference,fee}' END;
BEGIN
    IF to_jsonb(NEW) - moving IS DISTINCT FROM to_jsonb(OLD) - moving THEN
        PERFORM violates('transactions_append_only', 'transactions are only ever added');
    END IF;
    RETURN NEW;
END $$;
--> statement-breakpoint
-- Credit entries and the answers of tax authorities change in nothing but
-- the account they belong to. The credit of both accounts follows the entries.
CREATE FUNCTION change_owner_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF to_jsonb(NEW) - 'customer_id' IS DISTINCT FROM to_jsonb(OLD) - 'customer_id' THEN
        PERFORM violates(TG_ARGV[0], TG_ARGV[1]);
    END IF;
    RETURN NEW;
END $$;
--> statement-breakpoint
DROP TRIGGER append_only ON credit_entries;
--> statement-breakpoint
CREATE TRIGGER append_only BEFORE DELETE ON credit_entries FOR EACH ROW
    EXECUTE FUNCTION refuse('credit_entries_append_only', 'credit entries are only ever added');
--> statement-breakpoint
CREATE TRIGGER change BEFORE UPDATE ON credit_entries FOR EACH ROW
    EXECUTE FUNCTION change_owner_only('credit_entries_append_only', 'credit entries are only ever added');
--> statement-breakpoint
DROP TRIGGER append_only ON tax_id_checks;
--> statement-breakpoint
CREATE TRIGGER append_only BEFORE UPDATE ON tax_id_checks FOR EACH ROW
    EXECUTE FUNCTION change_owner_only('tax_id_checks_append_only', 'the answers of tax authorities are only ever added');
--> statement-breakpoint
CREATE FUNCTION move_credit() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    UPDATE customers SET credit = customers.credit + moved.amount
        FROM (SELECT account, sum(amount) AS amount FROM (
                SELECT customer_id AS account, amount FROM arriving
                UNION ALL SELECT customer_id, -amount FROM leaving) AS each
            GROUP BY account) AS moved
        WHERE customers.id = moved.account AND moved.amount <> 0;
    RETURN NULL;
END $$;
--> statement-breakpoint
CREATE TRIGGER move_credit AFTER UPDATE ON credit_entries REFERENCING OLD TABLE AS leaving NEW TABLE AS arriving
    FOR EACH STATEMENT EXECUTE FUNCTION move_credit();
--> statement-breakpoint
-- Time that was billed stays with its project, unless the account of the
-- project was erased: what it was billed as stays in the books.
CREATE OR REPLACE FUNCTION keep_billed_time() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        IF OLD.billable_id IS NOT NULL
                AND NOT is_erased((SELECT customer_id FROM projects WHERE id = OLD.project_id)) THEN
            PERFORM violates('time_entries_billed', 'time that was billed stays');
        END IF;
        RETURN OLD;
    END IF;
    IF OLD.billable_id IS NOT NULL AND (
        (NEW.project_id, NEW.started_at, NEW.ended_at) IS DISTINCT FROM (OLD.project_id, OLD.started_at, OLD.ended_at)
        OR (NEW.billable_id IS NOT NULL AND NEW.billable_id <> OLD.billable_id)
    ) THEN
        PERFORM violates('time_entries_billed', 'time that was billed stays as it was billed');
    END IF;
    RETURN NEW;
END $$;
--> statement-breakpoint
-- Whether a document names any of some keys, such as the IDs of records or
-- addresses, as one of its strings. Copies of what was erased are found by it.
-- The keys are those of an object, in which one is found at once among many.
CREATE FUNCTION mentions(doc jsonb, keys jsonb) RETURNS boolean LANGUAGE sql IMMUTABLE AS $$
    SELECT EXISTS (SELECT FROM jsonb_path_query(doc, 'strict $.**') AS found
        WHERE jsonb_typeof(found) = 'string' AND keys ? (found #>> '{}'))
$$;
--> statement-breakpoint
-- A mail or a call of a module that was on its way while its account was
-- erased is told of too late. The share of the account waits for that to end.
CREATE FUNCTION log_in_time() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    standing customer_status;
BEGIN
    SELECT status INTO standing FROM customers WHERE id = NEW.customer_id FOR KEY SHARE;
    RETURN CASE WHEN standing <> 'erased' THEN NEW END;
END $$;
--> statement-breakpoint
CREATE TRIGGER in_time BEFORE INSERT ON email_logs FOR EACH ROW WHEN (NEW.customer_id IS NOT NULL)
    EXECUTE FUNCTION log_in_time();
--> statement-breakpoint
CREATE TRIGGER in_time BEFORE INSERT ON module_logs FOR EACH ROW WHEN (NEW.customer_id IS NOT NULL)
    EXECUTE FUNCTION log_in_time();
--> statement-breakpoint
-- Every column that refers to an account, in whatever table there is, as the
-- database knows them. A table that is added later is among them by itself, and
-- so is one of a plugin, whether the plugin runs or not.
CREATE FUNCTION account_columns() RETURNS TABLE (holder regclass, named name) LANGUAGE sql STABLE AS $$
    SELECT c.conrelid::regclass, a.attname
        FROM pg_constraint c
        JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
        JOIN pg_class t ON t.oid = c.conrelid
        WHERE c.contype = 'f' AND c.confrelid = 'customers'::regclass AND c.conparentid = 0
        -- What others add refers to what is here, and not the other way round, so it goes first.
        ORDER BY t.relnamespace = 'public'::regnamespace, t.relname, a.attname
$$;
--> statement-breakpoint
-- Deletes what belongs to an account, but for some tables, and answers with the
-- IDs of it. They are found first, as some goes along with other things.
CREATE FUNCTION sweep_account(account uuid, kept regclass[]) RETURNS SETOF text LANGUAGE plpgsql AS $$
DECLARE
    place record;
BEGIN
    FOR place IN SELECT * FROM account_columns() WHERE holder <> ALL (kept) LOOP
        RETURN QUERY EXECUTE format('SELECT found.id FROM (SELECT to_jsonb(t) ->> ''id'' AS id FROM %s AS t WHERE %I = $1) AS found
            WHERE found.id IS NOT NULL', place.holder, place.named) USING account;
    END LOOP;
    FOR place IN SELECT * FROM account_columns() WHERE holder <> ALL (kept) LOOP
        EXECUTE format('DELETE FROM %s WHERE %I = $1', place.holder, place.named) USING account;
    END LOOP;
END $$;
--> statement-breakpoint
-- Gives everything that belongs to one account to another of the same currency.
-- Not every amount says its currency, such as what an affiliate has earned, so
-- the accounts are asked and not what they have.
CREATE FUNCTION move_account(merged uuid, remaining uuid) RETURNS void LANGUAGE plpgsql AS $$
DECLARE
    place record;
BEGIN
    IF (SELECT currency FROM customers WHERE id = merged)
            IS DISTINCT FROM (SELECT currency FROM customers WHERE id = remaining) THEN
        PERFORM violates('accounts_currency_differs', 'two accounts become one only in the same currency');
    END IF;
    FOR place IN SELECT * FROM account_columns() LOOP
        EXECUTE format('UPDATE %s SET %I = $2 WHERE %I = $1', place.holder, place.named, place.named)
            USING merged, remaining;
    END LOOP;
END $$;

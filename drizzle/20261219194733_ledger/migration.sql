-- The rules that a table definition cannot express. They hold whatever the
-- program does: what breaks one of them does not commit. Each refusal names
-- the rule it enforces as the violated constraint.

CREATE FUNCTION violates(rule text, message text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION '%', message USING ERRCODE = 'check_violation', CONSTRAINT = rule;
END $$;
--> statement-breakpoint
-- refuse (rule, message) forbids the operation it is a trigger of.
CREATE FUNCTION refuse() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    PERFORM violates(TG_ARGV[0], TG_ARGV[1]);
END $$;
--> statement-breakpoint
-- ---------------------------------------------------------------------
-- Money. Transactions and credit entries are the books, to which entries
-- are only added. customers.credit, invoices.paid and invoices.credit are
-- sums over them, kept here and nowhere else.

CREATE FUNCTION post_transaction() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    payment transactions;
BEGIN
    IF NEW.refund_of IS NOT NULL THEN
        SELECT * INTO payment FROM transactions WHERE id = NEW.refund_of;
        IF payment.invoice_id <> NEW.invoice_id OR payment.refund_of IS NOT NULL THEN
            PERFORM violates('transactions_refund_of', 'a refund belongs to a payment of the same invoice');
        END IF;
        IF (SELECT sum(amount) FROM transactions WHERE refund_of = payment.id) + payment.amount < 0 THEN
            PERFORM violates('transactions_refund_limit', 'no more can be refunded than was paid');
        END IF;
    END IF;
    UPDATE invoices SET paid = paid + NEW.amount WHERE id = NEW.invoice_id;
    RETURN NULL;
END $$;
--> statement-breakpoint
CREATE TRIGGER post AFTER INSERT ON transactions FOR EACH ROW EXECUTE FUNCTION post_transaction();
--> statement-breakpoint
CREATE FUNCTION post_credit_entry() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    UPDATE customers SET credit = credit + NEW.amount WHERE id = NEW.customer_id;
    IF NEW.invoice_id IS NOT NULL THEN
        UPDATE invoices SET credit = credit - NEW.amount WHERE id = NEW.invoice_id AND customer_id = NEW.customer_id;
        IF NOT FOUND THEN
            PERFORM violates('credit_entries_invoice', 'credit moves only between a customer and the customer''s own invoices');
        END IF;
    END IF;
    RETURN NULL;
END $$;
--> statement-breakpoint
CREATE TRIGGER post AFTER INSERT ON credit_entries FOR EACH ROW EXECUTE FUNCTION post_credit_entry();
--> statement-breakpoint
CREATE TRIGGER append_only BEFORE UPDATE OR DELETE ON transactions FOR EACH ROW
    EXECUTE FUNCTION refuse('transactions_append_only', 'transactions are only ever added');
--> statement-breakpoint
CREATE TRIGGER append_only BEFORE UPDATE OR DELETE ON credit_entries FOR EACH ROW
    EXECUTE FUNCTION refuse('credit_entries_append_only', 'credit entries are only ever added');
--> statement-breakpoint
-- At depth 0 the change does not come from the functions above.
CREATE TRIGGER derived_on_insert BEFORE INSERT ON customers FOR EACH ROW WHEN (NEW.credit <> 0)
    EXECUTE FUNCTION refuse('customers_credit_is_derived', 'credit is the sum of the credit entries');
--> statement-breakpoint
CREATE TRIGGER derived BEFORE UPDATE OF credit ON customers FOR EACH ROW WHEN (pg_trigger_depth() = 0)
    EXECUTE FUNCTION refuse('customers_credit_is_derived', 'credit is the sum of the credit entries');
--> statement-breakpoint
CREATE TRIGGER derived_on_insert BEFORE INSERT ON invoices FOR EACH ROW WHEN (NEW.paid <> 0 OR NEW.credit <> 0)
    EXECUTE FUNCTION refuse('invoices_held_is_derived', 'what an invoice holds is the sum of its entries');
--> statement-breakpoint
CREATE TRIGGER derived BEFORE UPDATE OF paid, credit ON invoices FOR EACH ROW WHEN (pg_trigger_depth() = 0)
    EXECUTE FUNCTION refuse('invoices_held_is_derived', 'what an invoice holds is the sum of its entries');
--> statement-breakpoint
-- ---------------------------------------------------------------------
-- Invoices. draft -> unpaid -> paid -> refunded, and from the first two to
-- cancelled. Once it is none of the first two its contents are final.

CREATE TRIGGER begins BEFORE INSERT ON invoices FOR EACH ROW WHEN (NEW.status NOT IN ('draft', 'unpaid'))
    EXECUTE FUNCTION refuse('invoices_begin', 'an invoice begins as a draft or unpaid');
--> statement-breakpoint
CREATE TRIGGER stays BEFORE DELETE ON invoices FOR EACH ROW WHEN (OLD.number IS NOT NULL)
    EXECUTE FUNCTION refuse('invoices_stay', 'an invoice that was issued stays in the books');
--> statement-breakpoint
CREATE FUNCTION change_invoice() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.status <> OLD.status AND (OLD.status, NEW.status) NOT IN (('draft', 'unpaid'), ('draft', 'cancelled'),
            ('unpaid', 'paid'), ('unpaid', 'cancelled'), ('paid', 'refunded')) THEN
        PERFORM violates('invoices_transition', format('an invoice that is %s cannot become %s', OLD.status, NEW.status));
    END IF;
    IF OLD.number IS NOT NULL AND NEW.number IS DISTINCT FROM OLD.number THEN
        PERFORM violates('invoices_number_final', 'an invoice keeps its number');
    END IF;
    IF OLD.status NOT IN ('draft', 'unpaid') AND (NEW.issued_on, NEW.due_on, NEW.subtotal, NEW.tax1, NEW.tax2, NEW.total)
            IS DISTINCT FROM (OLD.issued_on, OLD.due_on, OLD.subtotal, OLD.tax1, OLD.tax2, OLD.total) THEN
        PERFORM violates('invoices_final', format('an invoice that is %s cannot change', OLD.status));
    END IF;
    RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER change BEFORE UPDATE ON invoices FOR EACH ROW EXECUTE FUNCTION change_invoice();
--> statement-breakpoint
CREATE FUNCTION change_invoice_item() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    item  invoice_items := CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
    state invoice_status;
BEGIN
    SELECT status INTO state FROM invoices WHERE id = item.invoice_id;
    IF state NOT IN ('draft', 'unpaid') THEN
        PERFORM violates('invoices_final', format('an invoice that is %s cannot change', state));
    END IF;
    RETURN item;
END $$;
--> statement-breakpoint
CREATE TRIGGER change BEFORE INSERT OR UPDATE OR DELETE ON invoice_items FOR EACH ROW EXECUTE FUNCTION change_invoice_item();
--> statement-breakpoint
-- What must be true of an invoice when a transaction ends: its status says
-- what it holds, its totals are those of its lines, and the funds it sold
-- have gone to the customer's credit.
CREATE FUNCTION check_invoice() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    inv   invoices;
    held  bigint;
    lines bigint;
    funds bigint;
BEGIN
    IF TG_TABLE_NAME = 'invoices' THEN
        SELECT * INTO inv FROM invoices WHERE id = NEW.id;
    ELSIF TG_OP = 'DELETE' THEN
        SELECT * INTO inv FROM invoices WHERE id = OLD.invoice_id;
    ELSE
        SELECT * INTO inv FROM invoices WHERE id = NEW.invoice_id;
    END IF;
    IF inv.id IS NULL THEN
        RETURN NULL;
    END IF;
    held := inv.paid + inv.credit;
    SELECT coalesce(sum(amount), 0), coalesce(sum(amount) FILTER (WHERE kind = 'funds'), 0)
        INTO lines, funds FROM invoice_items WHERE invoice_id = inv.id;
    IF lines <> (CASE WHEN inv.tax_inclusive THEN inv.total ELSE inv.subtotal END) THEN
        PERFORM violates('invoices_lines', format('the totals of invoice %s are not those of its lines', inv.id));
    END IF;
    IF NOT (CASE inv.status
            WHEN 'unpaid' THEN held < inv.total
            WHEN 'paid' THEN held <= inv.total - funds AND (held > 0 OR inv.total - funds <= 0)
            ELSE held = 0 END) THEN
        PERFORM violates('invoices_held', format('invoice %s is %s and holds %s of %s', inv.id, inv.status, held, inv.total));
    END IF;
    RETURN NULL;
END $$;
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER consistent AFTER INSERT OR UPDATE ON invoices DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION check_invoice();
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER consistent AFTER INSERT OR UPDATE OR DELETE ON invoice_items DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION check_invoice();
--> statement-breakpoint
-- ---------------------------------------------------------------------
-- Accounts.

-- Every amount of a customer is in the customer's currency.
CREATE FUNCTION change_currency() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF EXISTS (SELECT FROM invoices WHERE customer_id = NEW.id) OR EXISTS (SELECT FROM services WHERE customer_id = NEW.id)
        OR EXISTS (SELECT FROM domains WHERE customer_id = NEW.id) OR EXISTS (SELECT FROM orders WHERE customer_id = NEW.id)
        OR EXISTS (SELECT FROM quotes WHERE customer_id = NEW.id) OR EXISTS (SELECT FROM credit_entries WHERE customer_id = NEW.id) THEN
        PERFORM violates('customers_currency_final', 'the currency of a customer with orders, invoices or credit cannot change');
    END IF;
    RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER change_currency BEFORE UPDATE OF currency ON customers FOR EACH ROW
    WHEN (NEW.currency <> OLD.currency) EXECUTE FUNCTION change_currency();
--> statement-breakpoint
-- Customers and contacts sign in with the same form, so that an address
-- belongs to one of them only.
CREATE FUNCTION claim_email() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP <> 'INSERT' THEN
        DELETE FROM logins WHERE email = OLD.email;
    END IF;
    IF TG_OP <> 'DELETE' THEN
        INSERT INTO logins (email) VALUES (NEW.email);
    END IF;
    RETURN NULL;
END $$;
--> statement-breakpoint
CREATE TRIGGER claim_email AFTER INSERT OR DELETE OR UPDATE OF email ON customers FOR EACH ROW EXECUTE FUNCTION claim_email();
--> statement-breakpoint
CREATE TRIGGER claim_email AFTER INSERT OR DELETE OR UPDATE OF email ON contacts FOR EACH ROW EXECUTE FUNCTION claim_email();
--> statement-breakpoint
-- Someone can always manage the staff.
CREATE FUNCTION keep_full_admin() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    PERFORM pg_advisory_xact_lock('admins'::regclass::oid::bigint);
    IF NOT EXISTS (SELECT FROM admins a JOIN roles r ON r.id = a.role_id WHERE NOT a.disabled AND a.password_hash IS NOT NULL AND r.permissions ? 'all') THEN
        PERFORM violates('admins_full_access', 'at least one administrator must keep full access');
    END IF;
    RETURN NULL;
END $$;
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER full_access AFTER INSERT OR UPDATE OR DELETE ON admins DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION keep_full_admin();
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER full_access AFTER UPDATE ON roles DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION keep_full_admin();
--> statement-breakpoint
-- ---------------------------------------------------------------------
-- Content.

-- No category is inside itself, directly or through others. The lock keeps
-- two of them from being moved into each other at the same time.
CREATE FUNCTION keep_tree() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    PERFORM pg_advisory_xact_lock('categories'::regclass::oid::bigint);
    IF EXISTS (
        WITH RECURSIVE above AS (
            SELECT NEW.parent_id AS id
            UNION SELECT c.parent_id FROM categories c JOIN above a ON c.id = a.id
        )
        SELECT FROM above WHERE id = NEW.id
    ) THEN
        PERFORM violates('categories_tree', 'a category cannot be inside itself');
    END IF;
    RETURN NULL;
END $$;
--> statement-breakpoint
CREATE TRIGGER tree AFTER INSERT OR UPDATE OF parent_id ON categories FOR EACH ROW
    WHEN (NEW.parent_id IS NOT NULL) EXECUTE FUNCTION keep_tree();

--> statement-breakpoint
-- ---------------------------------------------------------------------
-- The catalogue.

-- Amounts count the smallest unit of their currency.
CREATE FUNCTION change_decimals() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF EXISTS (SELECT FROM customers WHERE currency = OLD.code) OR EXISTS (SELECT FROM prices WHERE currency = OLD.code)
        OR EXISTS (SELECT FROM tld_prices WHERE currency = OLD.code) OR EXISTS (SELECT FROM promotions WHERE currency = OLD.code) THEN
        PERFORM violates('currencies_decimals_final', 'the decimals of a currency with prices or customers cannot change');
    END IF;
    RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER change_decimals BEFORE UPDATE OF decimals ON currencies FOR EACH ROW
    WHEN (NEW.decimals <> OLD.decimals) EXECUTE FUNCTION change_decimals();
--> statement-breakpoint
CREATE FUNCTION keep_default_currency() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF NOT EXISTS (SELECT FROM currencies WHERE is_default) THEN
        PERFORM violates('currencies_default_stays', 'one currency is the default');
    END IF;
    RETURN NULL;
END $$;
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER has_default AFTER UPDATE OR DELETE ON currencies DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION keep_default_currency();
--> statement-breakpoint
-- The choices of a service name values of options. These two functions do for
-- them what a foreign key does for a column.
CREATE FUNCTION refer_to_values() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    chosen uuid[] := ARRAY(SELECT DISTINCT (choice ->> 'value')::uuid FROM jsonb_array_elements(NEW.choices) choice);
    found  integer;
BEGIN
    PERFORM FROM option_values WHERE id = ANY (chosen) FOR KEY SHARE;
    GET DIAGNOSTICS found = ROW_COUNT;
    IF found < cardinality(chosen) THEN
        PERFORM violates('option_value_not_offered', 'a value that was chosen does not exist');
    END IF;
    RETURN NULL;
END $$;
--> statement-breakpoint
CREATE TRIGGER refer_to_values AFTER INSERT OR UPDATE OF choices ON services FOR EACH ROW EXECUTE FUNCTION refer_to_values();
--> statement-breakpoint
CREATE TRIGGER refer_to_values AFTER INSERT OR UPDATE OF choices ON upgrades FOR EACH ROW EXECUTE FUNCTION refer_to_values();
--> statement-breakpoint
CREATE FUNCTION keep_chosen_value() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    choice jsonb := jsonb_build_array(jsonb_build_object('value', OLD.id));
BEGIN
    IF EXISTS (SELECT FROM services WHERE choices @> choice) OR EXISTS (
            SELECT FROM upgrades u JOIN invoice_items i ON i.upgrade_id = u.id JOIN invoices v ON v.id = i.invoice_id
            WHERE v.status = 'unpaid' AND u.choices @> choice) THEN
        PERFORM violates('in_use', 'the value is chosen for a service');
    END IF;
    RETURN NULL;
END $$;
--> statement-breakpoint
CREATE TRIGGER stays AFTER DELETE ON option_values FOR EACH ROW EXECUTE FUNCTION keep_chosen_value();

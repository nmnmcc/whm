-- Money can be for several invoices, or for none. invoices.paid is the sum
-- over the allocations of an invoice, customers.credit that over the credit
-- entries of a customer, both kept here and nowhere else.

CREATE OR REPLACE FUNCTION post_transaction() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    about uuid := coalesce(NEW.refund_of, NEW.strike_of);
    moved transactions;
    rest  bigint;
BEGIN
    IF about IS NULL THEN
        RETURN NULL;
    END IF;
    SELECT * INTO moved FROM transactions WHERE id = about;
    IF moved.customer_id <> NEW.customer_id OR moved.refund_of IS NOT NULL OR moved.strike_of IS NOT NULL
        OR (NEW.refund_of IS NOT NULL AND moved.amount < 0) THEN
        PERFORM violates('transactions_refund_of', 'what goes back is of a payment of the same customer');
    END IF;
    SELECT moved.amount + sum(amount) INTO rest FROM transactions WHERE refund_of = about OR strike_of = about;
    IF rest * sign(moved.amount) < 0 THEN
        PERFORM violates('transactions_refund_limit', 'no more can be refunded than was paid');
    END IF;
    IF NEW.strike_of IS NOT NULL THEN
        IF rest <> 0 THEN
            PERFORM violates('transactions_struck', 'what is taken out of the books is taken out whole');
        END IF;
        UPDATE transactions SET is_struck = true WHERE id = about;
    END IF;
    RETURN NULL;
END $$;
--> statement-breakpoint
CREATE FUNCTION post_allocation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    UPDATE invoices SET paid = invoices.paid + NEW.amount FROM transactions
        WHERE transactions.id = NEW.transaction_id AND invoices.id = NEW.invoice_id AND invoices.customer_id = transactions.customer_id;
    IF NOT FOUND THEN
        PERFORM violates('allocations_invoice', 'money pays only the customer''s own invoices');
    END IF;
    RETURN NULL;
END $$;
--> statement-breakpoint
CREATE TRIGGER post AFTER INSERT ON allocations FOR EACH ROW EXECUTE FUNCTION post_allocation();
--> statement-breakpoint
CREATE TRIGGER append_only BEFORE UPDATE OR DELETE ON allocations FOR EACH ROW
    EXECUTE FUNCTION refuse('allocations_append_only', 'allocations are only ever added');
--> statement-breakpoint
-- What is there to read about money can be put right, if staff have written
-- it. Of what a processor told, only the note is theirs.
CREATE FUNCTION change_transaction() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    moving text[] := CASE WHEN OLD.admin_id IS NULL THEN '{note,is_struck}'
        ELSE '{note,is_struck,paid_on,gateway,reference,fee}' END;
BEGIN
    IF to_jsonb(NEW) - moving IS DISTINCT FROM to_jsonb(OLD) - moving THEN
        PERFORM violates('transactions_append_only', 'transactions are only ever added');
    END IF;
    RETURN NEW;
END $$;
--> statement-breakpoint
DROP TRIGGER append_only ON transactions;
--> statement-breakpoint
CREATE TRIGGER append_only BEFORE DELETE ON transactions FOR EACH ROW
    EXECUTE FUNCTION refuse('transactions_append_only', 'transactions are only ever added');
--> statement-breakpoint
CREATE TRIGGER change BEFORE UPDATE ON transactions FOR EACH ROW EXECUTE FUNCTION change_transaction();
--> statement-breakpoint
-- What must be true of some money when a transaction of the database ends,
-- with all that went back of it: no invoice has given more than it got, the
-- invoices have no more than there is, and no more than the rest is credit.
CREATE FUNCTION check_transaction() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    about  uuid;
    family uuid[];
    whole  bigint;
    least  bigint;
    shared bigint;
    credit bigint;
BEGIN
    SELECT coalesce(refund_of, strike_of, id) INTO about FROM transactions
        WHERE id = (CASE TG_TABLE_NAME WHEN 'transactions' THEN to_jsonb(NEW) ->> 'id' ELSE to_jsonb(NEW) ->> 'transaction_id' END)::uuid;
    IF about IS NULL THEN
        RETURN NULL;
    END IF;
    SELECT array_agg(id), sum(amount) INTO family, whole FROM transactions WHERE about IN (id, refund_of, strike_of);
    SELECT coalesce(min(amount), 0), coalesce(sum(amount), 0) INTO least, shared
        FROM (SELECT sum(amount) AS amount FROM allocations WHERE transaction_id = ANY (family) GROUP BY invoice_id) AS shares;
    SELECT coalesce(sum(amount), 0) INTO credit FROM credit_entries WHERE transaction_id = ANY (family);
    IF least < 0 OR shared > greatest(whole, 0) OR credit NOT IN (0, whole - shared) THEN
        PERFORM violates('transactions_allocated', format('what became of transaction %s is not what it was', about));
    END IF;
    RETURN NULL;
END $$;
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER consistent AFTER INSERT ON transactions DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION check_transaction();
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER consistent AFTER INSERT ON allocations DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION check_transaction();
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER consistent AFTER INSERT ON credit_entries DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW WHEN (NEW.transaction_id IS NOT NULL) EXECUTE FUNCTION check_transaction();
--> statement-breakpoint
-- Every amount of a customer is in the customer's currency.
CREATE OR REPLACE FUNCTION change_currency() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF EXISTS (SELECT FROM invoices WHERE customer_id = NEW.id) OR EXISTS (SELECT FROM services WHERE customer_id = NEW.id)
        OR EXISTS (SELECT FROM domains WHERE customer_id = NEW.id) OR EXISTS (SELECT FROM orders WHERE customer_id = NEW.id)
        OR EXISTS (SELECT FROM quotes WHERE customer_id = NEW.id) OR EXISTS (SELECT FROM credit_entries WHERE customer_id = NEW.id)
        OR EXISTS (SELECT FROM billables WHERE customer_id = NEW.id) OR EXISTS (SELECT FROM transactions WHERE customer_id = NEW.id) THEN
        PERFORM violates('customers_currency_final', 'the currency of a customer with orders, invoices or credit cannot change');
    END IF;
    RETURN NEW;
END $$;
--> statement-breakpoint
-- An invoice is paid on a day. Whatever else it names, beside these, is what it says.
CREATE OR REPLACE FUNCTION change_invoice() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    moving CONSTANT text[] := '{status,hold,due_on,paid_on,adjusted,paid,credit,gateway,replaced_by_id,reminders_sent,charges_tried,late_fee_added,is_final,payable}';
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
-- What is remembered of answers is forgotten when these change.
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON allocations
    FOR EACH STATEMENT EXECUTE FUNCTION note_change();

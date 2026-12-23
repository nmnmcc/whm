CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON imports
  FOR EACH STATEMENT EXECUTE FUNCTION note_change();
--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON origins
  FOR EACH STATEMENT EXECUTE FUNCTION note_change();
--> statement-breakpoint
-- What another system has cancelled or paid back is taken back by its own notes, which are in its books and not here.
CREATE OR REPLACE FUNCTION check_invoice() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    inv    invoices;
    held   bigint;
    lines  bigint;
    funds  bigint;
    billed bigint;
    others bigint;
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
    SELECT coalesce(sum(amount) FILTER (WHERE correction_id IS NULL), 0),
            coalesce(sum(amount - credited) FILTER (WHERE kind = 'funds'), 0),
            count(*) FILTER (WHERE standing = 'billed'),
            count(*) FILTER (WHERE standing <> 'billed' AND credited <> amount)
        INTO lines, funds, billed, others FROM invoice_items WHERE invoice_id = inv.id;
    IF lines <> (CASE WHEN inv.tax_inclusive THEN inv.total ELSE inv.subtotal END) THEN
        PERFORM violates('invoices_lines', format('the totals of invoice %s are not those of its lines', inv.id));
    END IF;
    IF NOT (CASE inv.status
            WHEN 'unpaid' THEN held < inv.payable
            WHEN 'paid' THEN held = inv.payable - funds
            ELSE held = 0 END) THEN
        PERFORM violates('invoices_held', format('invoice %s is %s and holds %s of %s', inv.id, inv.status, held, inv.payable));
    END IF;
    IF inv.status IN ('cancelled', 'refunded') AND billed > 0
            OR inv.past IS DISTINCT FROM 'settled'
                AND (inv.status IN ('cancelled', 'refunded') AND inv.is_final AND inv.payable <> 0 OR inv.is_final AND others > 0) THEN
        PERFORM violates('invoices_withdrawn', format('what was withdrawn of invoice %s is not taken back', inv.id));
    END IF;
    RETURN NULL;
END $$;
--> statement-breakpoint
-- An invoice that came unpaid can be paid in the other system after all. Then all of it is in the books of that one.
CREATE OR REPLACE FUNCTION change_invoice() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    moving CONSTANT text[] := '{customer_id,status,hold,due_on,paid_on,adjusted,paid,credit,gateway,replaced_by_id,reminders_sent,overdue_notices,charges_tried,late_fee_added,is_final,payable}'
        || CASE WHEN (OLD.past, NEW.past, OLD.status, NEW.status) = ('open', 'settled', 'unpaid', 'paid') THEN '{past}'::text[] ELSE '{}' END;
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

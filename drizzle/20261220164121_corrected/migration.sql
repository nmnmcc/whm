-- What an invoice says is final as soon as it has its number, and only
-- corrections change what there is to pay. The rules of the ledger say it
-- again for that.

INSERT INTO counters (document, last) VALUES ('invoice', 0), ('proforma', 0), ('credit_note', 0), ('debit_note', 0);
--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON corrections
    FOR EACH STATEMENT EXECUTE FUNCTION note_change();
--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON credited_items
    FOR EACH STATEMENT EXECUTE FUNCTION note_change();
--> statement-breakpoint
-- ---------------------------------------------------------------------
-- Corrections are books as well: invoices.adjusted and invoice_items.credited
-- are sums over them, kept here and nowhere else.

CREATE FUNCTION post_correction() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    UPDATE invoices SET adjusted = adjusted + CASE NEW.kind WHEN 'debit_note' THEN NEW.total ELSE -NEW.total END
        WHERE id = NEW.invoice_id;
    RETURN NULL;
END $$;
--> statement-breakpoint
CREATE TRIGGER post AFTER INSERT ON corrections FOR EACH ROW EXECUTE FUNCTION post_correction();
--> statement-breakpoint
CREATE FUNCTION post_credited_item() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    UPDATE invoice_items i SET credited = i.credited + NEW.amount FROM corrections c
        WHERE i.id = NEW.item_id AND c.id = NEW.correction_id AND c.invoice_id = i.invoice_id AND c.kind = 'credit_note';
    IF NOT FOUND THEN
        PERFORM violates('credited_items_invoice', 'a credit note takes back lines of its own invoice');
    END IF;
    RETURN NULL;
END $$;
--> statement-breakpoint
CREATE TRIGGER post AFTER INSERT ON credited_items FOR EACH ROW EXECUTE FUNCTION post_credited_item();
--> statement-breakpoint
CREATE TRIGGER append_only BEFORE UPDATE OR DELETE ON corrections FOR EACH ROW
    EXECUTE FUNCTION refuse('corrections_append_only', 'corrections are only ever added');
--> statement-breakpoint
CREATE TRIGGER append_only BEFORE UPDATE OR DELETE ON credited_items FOR EACH ROW
    EXECUTE FUNCTION refuse('corrections_append_only', 'corrections are only ever added');
--> statement-breakpoint
CREATE TRIGGER adjusted_on_insert BEFORE INSERT ON invoices FOR EACH ROW WHEN (NEW.adjusted <> 0)
    EXECUTE FUNCTION refuse('invoices_adjusted_is_derived', 'what corrects an invoice is the sum of its corrections');
--> statement-breakpoint
CREATE TRIGGER adjusted BEFORE UPDATE OF adjusted ON invoices FOR EACH ROW WHEN (pg_trigger_depth() = 0)
    EXECUTE FUNCTION refuse('invoices_adjusted_is_derived', 'what corrects an invoice is the sum of its corrections');
--> statement-breakpoint
CREATE TRIGGER credited_on_insert BEFORE INSERT ON invoice_items FOR EACH ROW WHEN (NEW.credited <> 0)
    EXECUTE FUNCTION refuse('invoice_items_credited_is_derived', 'what is taken back of a line is the sum of its credit notes');
--> statement-breakpoint
CREATE TRIGGER credited BEFORE UPDATE OF credited ON invoice_items FOR EACH ROW WHEN (pg_trigger_depth() = 0)
    EXECUTE FUNCTION refuse('invoice_items_credited_is_derived', 'what is taken back of a line is the sum of its credit notes');
--> statement-breakpoint
-- The totals of a correction are those of its lines.
CREATE FUNCTION check_correction() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    lines bigint;
BEGIN
    IF NEW.kind = 'credit_note' THEN
        SELECT sum(amount) INTO lines FROM credited_items WHERE correction_id = NEW.id;
    ELSE
        SELECT sum(amount) INTO lines FROM invoice_items WHERE correction_id = NEW.id AND invoice_id = NEW.invoice_id;
    END IF;
    IF lines IS DISTINCT FROM (SELECT CASE WHEN tax_inclusive THEN NEW.total ELSE NEW.subtotal END FROM invoices WHERE id = NEW.invoice_id) THEN
        PERFORM violates('corrections_lines', format('the totals of correction %s are not those of its lines', NEW.number));
    END IF;
    RETURN NULL;
END $$;
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER consistent AFTER INSERT ON corrections DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION check_correction();
--> statement-breakpoint
-- ---------------------------------------------------------------------
-- Invoices. draft -> unpaid -> paid -> refunded, and from the first two to
-- cancelled. One that was paid is unpaid again if something is added to it,
-- or if its payment turns out to be none.

CREATE OR REPLACE FUNCTION change_invoice() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.status <> OLD.status AND (OLD.status, NEW.status) NOT IN (('draft', 'unpaid'), ('draft', 'cancelled'),
            ('unpaid', 'paid'), ('unpaid', 'cancelled'), ('paid', 'unpaid'), ('paid', 'refunded')) THEN
        PERFORM violates('invoices_transition', format('an invoice that is %s cannot become %s', OLD.status, NEW.status));
    END IF;
    IF OLD.proforma IS NOT NULL AND NEW.proforma IS DISTINCT FROM OLD.proforma THEN
        PERFORM violates('invoices_number_final', 'a proforma keeps its number');
    END IF;
    IF (OLD.is_final OR OLD.status NOT IN ('draft', 'unpaid')) AND (NEW.customer_id, NEW.number, NEW.issued_on, NEW.due_as_issued,
                NEW.language, NEW.seller, NEW.buyer, NEW.subtotal, NEW.tax1, NEW.tax2, NEW.total, NEW.tax1_name, NEW.tax2_name,
                NEW.tax1_rate, NEW.tax2_rate, NEW.tax_compound, NEW.tax_inclusive, NEW.notes)
            IS DISTINCT FROM (OLD.customer_id, OLD.number, OLD.issued_on, OLD.due_as_issued,
                OLD.language, OLD.seller, OLD.buyer, OLD.subtotal, OLD.tax1, OLD.tax2, OLD.total, OLD.tax1_name, OLD.tax2_name,
                OLD.tax1_rate, OLD.tax2_rate, OLD.tax_compound, OLD.tax_inclusive, OLD.notes) THEN
        PERFORM violates('invoices_final', 'what an invoice says cannot change once it is issued');
    END IF;
    RETURN NEW;
END $$;
--> statement-breakpoint
-- A final invoice gets lines only with the debit note that adds them. Of the
-- lines that are there, only what became of them changes.
CREATE OR REPLACE FUNCTION change_invoice_item() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    item invoice_items := CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
    inv  invoices;
BEGIN
    SELECT * INTO inv FROM invoices WHERE id = item.invoice_id;
    IF TG_OP = 'INSERT' AND (item.correction_id IS NOT NULL) <> inv.is_final
        OR TG_OP = 'DELETE' AND inv.is_final
        OR TG_OP <> 'UPDATE' AND inv.status NOT IN ('draft', 'unpaid', 'paid')
        OR TG_OP = 'UPDATE' AND (inv.is_final OR inv.status NOT IN ('draft', 'unpaid'))
            AND to_jsonb(NEW) - '{standing,credited}'::text[] IS DISTINCT FROM to_jsonb(OLD) - '{standing,credited}'::text[] THEN
        PERFORM violates('invoices_final', 'what an invoice says cannot change once it is issued');
    END IF;
    RETURN item;
END $$;
--> statement-breakpoint
-- What must be true of an invoice when a transaction ends: its status says
-- what it holds, its totals are those of its lines, the funds it sold have
-- gone to the customer's credit, and nothing is left to pay of what was
-- withdrawn.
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
    IF (inv.status IN ('cancelled', 'refunded') AND (billed > 0 OR inv.is_final AND inv.payable <> 0)) OR (inv.is_final AND others > 0) THEN
        PERFORM violates('invoices_withdrawn', format('what was withdrawn of invoice %s is not taken back', inv.id));
    END IF;
    RETURN NULL;
END $$;

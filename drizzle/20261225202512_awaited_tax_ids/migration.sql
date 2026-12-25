ALTER TABLE "invoices" ADD COLUMN "awaits_tax_id" boolean DEFAULT false NOT NULL;
--> statement-breakpoint
-- Whether an invoice still waits for an authority is nothing that it says.
CREATE OR REPLACE FUNCTION change_invoice() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    moving CONSTANT text[] := '{customer_id,status,hold,transfer_until,due_on,paid_on,adjusted,paid,credit,gateway,replaced_by_id,reminders_sent,overdue_notices,charges_tried,charge_told,late_fee_added,is_final,payable,awaits_tax_id}'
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

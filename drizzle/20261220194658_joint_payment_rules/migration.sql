CREATE FUNCTION check_joint_payment() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF NOT EXISTS (SELECT FROM joint_payments JOIN invoices USING (customer_id)
            WHERE joint_payments.id = NEW.joint_payment_id AND invoices.id = NEW.invoice_id) THEN
        PERFORM violates('joint_payment_invoices_customer', 'invoices that are paid at once belong to one customer');
    END IF;
    RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER check_customer BEFORE INSERT OR UPDATE ON joint_payment_invoices
    FOR EACH ROW EXECUTE FUNCTION check_joint_payment();
--> statement-breakpoint
-- What is remembered of answers is forgotten when these change.
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON joint_payments
    FOR EACH STATEMENT EXECUTE FUNCTION note_change();
--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON joint_payment_invoices
    FOR EACH STATEMENT EXECUTE FUNCTION note_change();

-- What a commission is worth follows from its invoice: the share that is left
-- of the lines it was earned with, and nothing while their payment is taken
-- back. It is worked out here and nowhere else.
CREATE FUNCTION value_commission() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    service uuid;
    rest    bigint;
BEGIN
    SELECT service_id INTO service FROM referrals WHERE id = NEW.referral_id;
    IF NEW.matures_on IS NULL THEN
        NEW.amount := 0;
    ELSIF service IS NOT NULL THEN
        SELECT coalesce(sum(amount - credited), 0) INTO rest FROM invoice_items
            WHERE invoice_id = NEW.invoice_id AND service_id = service AND standing = 'billed';
        NEW.amount := CASE WHEN rest <= 0 THEN 0
            ELSE least(NEW.earned, round(NEW.earned::numeric * rest / coalesce(NEW.price, rest))) END;
    ELSIF TG_OP = 'UPDATE' THEN
        -- The service was erased with its customer, and its lines have forgotten it. What was earned with it stays.
        NEW.amount := OLD.amount;
    END IF;
    RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER value BEFORE INSERT OR UPDATE ON commissions FOR EACH ROW EXECUTE FUNCTION value_commission();
--> statement-breakpoint
CREATE FUNCTION revalue_commissions() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    UPDATE commissions SET amount = commissions.amount FROM referrals
        WHERE commissions.invoice_id = NEW.invoice_id AND referrals.id = commissions.referral_id AND referrals.service_id = NEW.service_id;
    RETURN NULL;
END $$;
--> statement-breakpoint
CREATE TRIGGER revalue AFTER UPDATE OF amount, credited, standing ON invoice_items FOR EACH ROW
    WHEN (NEW.service_id IS NOT NULL) EXECUTE FUNCTION revalue_commissions();
--> statement-breakpoint
UPDATE commissions SET matures_on = CASE WHEN invoices.paid_on IS NULL THEN NULL ELSE commissions.matures_on END
    FROM invoices WHERE invoices.id = commissions.invoice_id;

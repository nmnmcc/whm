-- What is remembered of answers is forgotten when these change.
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON order_labels
    FOR EACH STATEMENT EXECUTE FUNCTION note_change();
--> statement-breakpoint
-- A line names what it is for when it is written. It only forgets that with
-- the record itself, which changes nothing that the invoice says.
CREATE TRIGGER named BEFORE INSERT ON invoice_items FOR EACH ROW
    WHEN (NEW.kind IN ('service', 'setup', 'promo') AND NEW.service_id IS NULL
        OR NEW.kind IN ('domain_register', 'domain_transfer', 'domain_renew') AND NEW.domain_id IS NULL
        OR NEW.kind = 'upgrade' AND NEW.upgrade_id IS NULL)
    EXECUTE FUNCTION refuse('invoice_items_named', 'a line names what it is for');
--> statement-breakpoint
DROP TRIGGER change ON invoice_items;
--> statement-breakpoint
CREATE TRIGGER change BEFORE INSERT OR DELETE ON invoice_items FOR EACH ROW EXECUTE FUNCTION change_invoice_item();
--> statement-breakpoint
CREATE TRIGGER change_content BEFORE UPDATE ON invoice_items FOR EACH ROW
    WHEN (pg_trigger_depth() = 0 OR to_jsonb(NEW) - '{service_id,domain_id,upgrade_id}'::text[]
        IS DISTINCT FROM to_jsonb(OLD) - '{service_id,domain_id,upgrade_id}'::text[])
    EXECUTE FUNCTION change_invoice_item();
--> statement-breakpoint
-- Records of services and domains are only deleted once these have ended, and
-- if no invoice names them that was paid or still can be.
CREATE FUNCTION keep_record() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    named boolean;
BEGIN
    IF TG_TABLE_NAME = 'services' THEN
        SELECT EXISTS (SELECT FROM invoice_items i JOIN invoices v ON v.id = i.invoice_id
            WHERE v.status IN ('draft', 'unpaid', 'paid')
                AND (i.service_id = OLD.id OR i.upgrade_id IN (SELECT id FROM upgrades WHERE service_id = OLD.id))) INTO named;
    ELSE
        SELECT EXISTS (SELECT FROM invoice_items i JOIN invoices v ON v.id = i.invoice_id
            WHERE v.status IN ('draft', 'unpaid', 'paid') AND i.domain_id = OLD.id) INTO named;
    END IF;
    IF named OR OLD.status::text NOT IN ('terminated', 'cancelled', 'expired', 'transferred_away', 'fraud') THEN
        PERFORM violates('record_needed', 'the record has not ended, or an invoice names it');
    END IF;
    RETURN OLD;
END $$;
--> statement-breakpoint
CREATE TRIGGER stays BEFORE DELETE ON services FOR EACH ROW EXECUTE FUNCTION keep_record();
--> statement-breakpoint
CREATE TRIGGER stays BEFORE DELETE ON domains FOR EACH ROW EXECUTE FUNCTION keep_record();
--> statement-breakpoint
-- An order is only deleted after it was withdrawn.
CREATE TRIGGER stays BEFORE DELETE ON orders FOR EACH ROW WHEN (OLD.status NOT IN ('cancelled', 'fraud'))
    EXECUTE FUNCTION refuse('order_not_withdrawn', 'only an order that was withdrawn is deleted');

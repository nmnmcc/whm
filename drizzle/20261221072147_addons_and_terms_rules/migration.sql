-- An add-on is a service below another one, and that is all the depth there
-- is: what has a service above it has none below it.
CREATE FUNCTION place_service() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF EXISTS (SELECT FROM services WHERE id = NEW.parent_id AND parent_id IS NOT NULL)
            OR EXISTS (SELECT FROM services WHERE parent_id = NEW.id) THEN
        PERFORM violates('services_depth', 'an add-on has no add-ons of its own');
    END IF;
    RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER place BEFORE INSERT OR UPDATE OF parent_id ON services FOR EACH ROW WHEN (NEW.parent_id IS NOT NULL)
    EXECUTE FUNCTION place_service();
--> statement-breakpoint
-- What is remembered of answers is forgotten when these change.
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON product_addons
    FOR EACH STATEMENT EXECUTE FUNCTION note_change();
--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON order_labels
    FOR EACH STATEMENT EXECUTE FUNCTION note_change();
--> statement-breakpoint
-- A line names what it is for when it is written. It only forgets that with
-- the record itself, which changes nothing that the invoice says.
CREATE TRIGGER named BEFORE INSERT ON invoice_items FOR EACH ROW
    WHEN (NEW.kind::text IN ('service', 'setup', 'promo') AND NEW.service_id IS NULL
        OR NEW.kind::text IN ('domain_register', 'domain_transfer', 'domain_renew', 'domain_late') AND NEW.domain_id IS NULL
        OR NEW.kind::text = 'domain_extra' AND NEW.domain_extra_id IS NULL
        OR NEW.kind::text = 'upgrade' AND NEW.upgrade_id IS NULL)
    EXECUTE FUNCTION refuse('invoice_items_named', 'a line names what it is for');
--> statement-breakpoint
DROP TRIGGER change ON invoice_items;
--> statement-breakpoint
CREATE TRIGGER change BEFORE INSERT OR DELETE ON invoice_items FOR EACH ROW EXECUTE FUNCTION change_invoice_item();
--> statement-breakpoint
CREATE TRIGGER change_content BEFORE UPDATE ON invoice_items FOR EACH ROW
    WHEN (pg_trigger_depth() = 0
        OR to_jsonb(NEW) - '{service_id,domain_id,domain_extra_id,upgrade_id}'::text[]
            IS DISTINCT FROM to_jsonb(OLD) - '{service_id,domain_id,domain_extra_id,upgrade_id}'::text[])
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
CREATE TRIGGER stays BEFORE DELETE ON services FOR EACH ROW EXECUTE FUNCTION keep_record();
--> statement-breakpoint
CREATE TRIGGER stays BEFORE DELETE ON domains FOR EACH ROW EXECUTE FUNCTION keep_record();
--> statement-breakpoint
-- An order is only deleted after it was withdrawn.
CREATE TRIGGER stays BEFORE DELETE ON orders FOR EACH ROW WHEN (OLD.status NOT IN ('cancelled', 'fraud'))
    EXECUTE FUNCTION refuse('order_not_withdrawn', 'only an order that was withdrawn is deleted');

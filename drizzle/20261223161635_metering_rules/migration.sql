-- What is remembered of answers is forgotten when these change.
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON usage_terms
    FOR EACH STATEMENT EXECUTE FUNCTION note_change();
--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON usage_prices
    FOR EACH STATEMENT EXECUTE FUNCTION note_change();
--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON meters
    FOR EACH STATEMENT EXECUTE FUNCTION note_change();
--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON unread_services
    FOR EACH STATEMENT EXECUTE FUNCTION note_change();
--> statement-breakpoint
-- What a service used on a day is counted by one meter at most, and so is
-- charged once at most. The days of meters do not overlap.
ALTER TABLE meters ADD CONSTRAINT meters_days_once
    EXCLUDE USING gist (service_id WITH =, metric WITH =, daterange(starts_on, ends_on) WITH &&);
--> statement-breakpoint
-- What was agreed for a meter holds as long as it counts. A meter that is
-- closed never changes.
CREATE FUNCTION change_meter() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    moving CONSTANT text[] := '{ends_on,statement,amount,warned}';
BEGIN
    IF OLD.ends_on IS NOT NULL OR to_jsonb(NEW) - moving IS DISTINCT FROM to_jsonb(OLD) - moving THEN
        PERFORM violates('meters_final', 'a meter keeps what was agreed, and does not change once it is closed');
    END IF;
    RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER change BEFORE UPDATE ON meters FOR EACH ROW EXECUTE FUNCTION change_meter();
--> statement-breakpoint
-- Nothing is added to a day whose meter is closed: nobody would ever pay for
-- it. The days themselves may be forgotten, as the meter says what they came to.
CREATE FUNCTION keep_counted_day() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF EXISTS (SELECT FROM meters WHERE service_id = NEW.service_id AND metric = NEW.metric
            AND NEW.day >= starts_on AND NEW.day < ends_on) THEN
        PERFORM violates('usage_days_counted', 'the meter of this day is closed');
    END IF;
    RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER counted BEFORE INSERT OR UPDATE ON usage_days FOR EACH ROW EXECUTE FUNCTION keep_counted_day();
--> statement-breakpoint
-- Lines name what they are for when they are written, and forget it only with
-- the record. A meter is among that.
DROP TRIGGER named ON invoice_items;
--> statement-breakpoint
CREATE TRIGGER named BEFORE INSERT ON invoice_items FOR EACH ROW
    WHEN (NEW.kind::text IN ('service', 'setup', 'promo') AND NEW.service_id IS NULL
        OR NEW.kind::text IN ('domain_register', 'domain_transfer', 'domain_renew', 'domain_late') AND NEW.domain_id IS NULL
        OR NEW.kind::text = 'domain_extra' AND NEW.domain_extra_id IS NULL
        OR NEW.kind::text = 'upgrade' AND NEW.upgrade_id IS NULL
        OR NEW.kind::text = 'usage' AND NEW.meter_id IS NULL)
    EXECUTE FUNCTION refuse('invoice_items_named', 'a line names what it is for');
--> statement-breakpoint
DROP TRIGGER change_content ON invoice_items;
--> statement-breakpoint
CREATE TRIGGER change_content BEFORE UPDATE ON invoice_items FOR EACH ROW
    WHEN (pg_trigger_depth() = 0
        OR to_jsonb(NEW) - '{service_id,domain_id,domain_extra_id,upgrade_id,meter_id}'::text[]
            IS DISTINCT FROM to_jsonb(OLD) - '{service_id,domain_id,domain_extra_id,upgrade_id,meter_id}'::text[])
    EXECUTE FUNCTION change_invoice_item();
--> statement-breakpoint
-- A service is also needed as long as something that it has used is not
-- invoiced, or stands on an invoice.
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
                AND (i.service_id = OLD.id OR i.upgrade_id IN (SELECT id FROM upgrades WHERE service_id = OLD.id)
                    OR i.meter_id IN (SELECT id FROM meters WHERE service_id = OLD.id)))
            OR EXISTS (SELECT FROM meters m WHERE m.service_id = OLD.id AND m.amount > 0
                AND NOT EXISTS (SELECT FROM invoice_items i WHERE i.meter_id = m.id AND i.standing <> 'withdrawn'))
            INTO named;
    ELSE
        SELECT EXISTS (SELECT FROM invoice_items i JOIN invoices v ON v.id = i.invoice_id
            WHERE v.status IN ('draft', 'unpaid', 'paid') AND i.standing = 'billed'
                AND (i.domain_id = OLD.id OR i.domain_extra_id IN (SELECT id FROM domain_extras WHERE domain_id = OLD.id)))
            INTO named;
    END IF;
    IF named OR OLD.status::text NOT IN ('terminated', 'cancelled', 'expired', 'transferred_away', 'fraud') THEN
        PERFORM violates('record_needed', 'the record has not ended, or an invoice names it or will');
    END IF;
    RETURN OLD;
END $$;
--> statement-breakpoint
-- The prices for what is used are in the smallest unit of a currency too.
CREATE OR REPLACE FUNCTION change_decimals() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF EXISTS (SELECT FROM customers WHERE currency = OLD.code) OR EXISTS (SELECT FROM prices WHERE currency = OLD.code)
        OR EXISTS (SELECT FROM tld_prices WHERE currency = OLD.code) OR EXISTS (SELECT FROM promotions WHERE currency = OLD.code)
        OR EXISTS (SELECT FROM usage_prices WHERE currency = OLD.code) THEN
        PERFORM violates('currencies_decimals_final', 'the decimals of a currency with prices or customers cannot change');
    END IF;
    RETURN NEW;
END $$;

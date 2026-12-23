-- What can be changed into each other is set up in the same way, so that a change that is paid can be made.
DELETE FROM product_upgrades u USING products a, products b
    WHERE a.id = u.product_id AND b.id = u.upgrade_id
        AND (a.module IS DISTINCT FROM b.module OR (a.feature IS NULL) <> (b.feature IS NULL));
--> statement-breakpoint
-- A service whose server has another panel than its product has no account there that wsctl could reach.
UPDATE services s SET server_id = NULL FROM products p, servers v
    WHERE p.id = s.product_id AND v.id = s.server_id AND p.module <> v.module;
--> statement-breakpoint
-- Whoever changes how a product is set up waits for those who put services at servers or offer changes, and they for them.
CREATE FUNCTION keep_exchange() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    PERFORM pg_advisory_xact_lock_shared('products'::regclass::oid::bigint);
    IF EXISTS (
        SELECT FROM products a, products b WHERE a.id = NEW.product_id AND b.id = NEW.upgrade_id
            AND (a.module IS DISTINCT FROM b.module OR (a.feature IS NULL) <> (b.feature IS NULL))
    ) THEN
        PERFORM violates('product_upgrades_panel', 'both products must be set up in the same way');
    END IF;
    RETURN NULL;
END $$;
--> statement-breakpoint
CREATE TRIGGER same_panel AFTER INSERT OR UPDATE ON product_upgrades FOR EACH ROW EXECUTE FUNCTION keep_exchange();
--> statement-breakpoint
-- An account is at the panel of its product, and stays there with what its customer was billed for a change to.
CREATE FUNCTION keep_account() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    PERFORM pg_advisory_xact_lock_shared('products'::regclass::oid::bigint);
    IF EXISTS (
        SELECT FROM servers v, products p WHERE v.id = NEW.server_id AND p.module <> v.module
            AND (p.id = NEW.product_id OR p.id IN (
                SELECT u.product_id FROM upgrades u JOIN invoice_items i ON i.upgrade_id = u.id JOIN invoices n ON n.id = i.invoice_id
                WHERE u.service_id = NEW.id AND i.standing = 'billed' AND n.status = 'unpaid'))
    ) THEN
        PERFORM violates('services_panel', 'the server must have the panel of the product');
    END IF;
    RETURN NULL;
END $$;
--> statement-breakpoint
CREATE TRIGGER same_panel AFTER INSERT OR UPDATE OF product_id, server_id ON services FOR EACH ROW
    WHEN (NEW.server_id IS NOT NULL) EXECUTE FUNCTION keep_account();
--> statement-breakpoint
CREATE FUNCTION keep_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    PERFORM pg_advisory_xact_lock_shared('products'::regclass::oid::bigint);
    IF EXISTS (
        SELECT FROM services s JOIN servers v ON v.id = s.server_id JOIN products p ON p.id = NEW.product_id
        WHERE s.id = NEW.service_id AND p.module <> v.module
    ) THEN
        PERFORM violates('services_panel', 'the server must have the panel of the product');
    END IF;
    RETURN NULL;
END $$;
--> statement-breakpoint
CREATE TRIGGER same_panel AFTER INSERT ON upgrades FOR EACH ROW EXECUTE FUNCTION keep_change();
--> statement-breakpoint
CREATE FUNCTION keep_delivery() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    PERFORM pg_advisory_xact_lock('products'::regclass::oid::bigint);
    IF EXISTS (
        SELECT FROM product_upgrades u JOIN products p ON p.id IN (u.product_id, u.upgrade_id) AND p.id <> NEW.id
        WHERE NEW.id IN (u.product_id, u.upgrade_id)
            AND (p.module IS DISTINCT FROM NEW.module OR (p.feature IS NULL) <> (NEW.feature IS NULL))
    ) THEN
        PERFORM violates('product_upgrades_panel', 'both products must be set up in the same way');
    END IF;
    IF EXISTS (
        SELECT FROM services s JOIN servers v ON v.id = s.server_id WHERE s.product_id = NEW.id AND v.module <> NEW.module
    ) OR EXISTS (
        SELECT FROM upgrades u JOIN services s ON s.id = u.service_id JOIN servers v ON v.id = s.server_id
            JOIN invoice_items i ON i.upgrade_id = u.id JOIN invoices n ON n.id = i.invoice_id
        WHERE u.product_id = NEW.id AND v.module <> NEW.module AND i.standing = 'billed' AND n.status = 'unpaid'
    ) THEN
        PERFORM violates('services_panel', 'the product has services at servers with its panel');
    END IF;
    RETURN NULL;
END $$;
--> statement-breakpoint
CREATE TRIGGER same_panel AFTER UPDATE OF module, feature ON products FOR EACH ROW
    WHEN (OLD.module IS DISTINCT FROM NEW.module OR (OLD.feature IS NULL) <> (NEW.feature IS NULL))
    EXECUTE FUNCTION keep_delivery();
--> statement-breakpoint
CREATE TRIGGER panel_stays BEFORE UPDATE OF module ON servers FOR EACH ROW WHEN (OLD.module <> NEW.module)
    EXECUTE FUNCTION refuse('servers_panel', 'a server keeps its panel, as its accounts are there');

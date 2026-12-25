-- A discount has its amounts under the codes of their currencies. These two
-- functions do for them what a foreign key does for a column.
CREATE FUNCTION refer_in_discount() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    named text[] := ARRAY(SELECT jsonb_object_keys(NEW.discount -> 'amounts'));
    found integer;
BEGIN
    PERFORM FROM currencies WHERE code = ANY (named) FOR KEY SHARE;
    GET DIAGNOSTICS found = ROW_COUNT;
    IF found < cardinality(named) THEN
        RAISE EXCEPTION 'a discount has an amount in a currency that does not exist' USING ERRCODE = 'foreign_key_violation';
    END IF;
    RETURN NULL;
END $$;
--> statement-breakpoint
CREATE TRIGGER refer_in_discount AFTER INSERT OR UPDATE OF discount ON promotions FOR EACH ROW
    WHEN (NEW.discount ? 'amounts') EXECUTE FUNCTION refer_in_discount();
--> statement-breakpoint
CREATE FUNCTION keep_promoted() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF EXISTS (SELECT FROM promotions WHERE discount -> 'amounts' ? OLD.code) THEN
        PERFORM violates('in_use', 'a promotion has an amount in this currency');
    END IF;
    RETURN NULL;
END $$;
--> statement-breakpoint
CREATE TRIGGER keep_promoted AFTER DELETE ON currencies FOR EACH ROW EXECUTE FUNCTION keep_promoted();
--> statement-breakpoint
CREATE OR REPLACE FUNCTION change_decimals() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF EXISTS (SELECT FROM customers WHERE currency = OLD.code) OR EXISTS (SELECT FROM prices WHERE currency = OLD.code)
        OR EXISTS (SELECT FROM tld_prices WHERE currency = OLD.code) OR EXISTS (SELECT FROM usage_prices WHERE currency = OLD.code)
        OR EXISTS (SELECT FROM promotions WHERE discount -> 'amounts' ? OLD.code) THEN
        PERFORM violates('currencies_decimals_final', 'the decimals of a currency with prices or customers cannot change');
    END IF;
    RETURN NEW;
END $$;

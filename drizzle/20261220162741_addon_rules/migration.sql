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
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON product_addons
    FOR EACH STATEMENT EXECUTE FUNCTION note_change();

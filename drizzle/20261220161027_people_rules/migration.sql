CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON users
    FOR EACH STATEMENT EXECUTE FUNCTION note_change();
--> statement-breakpoint
-- A new session changes no answer that was given before, as nobody could ask
-- with its token. Neither does one that lasts longer.
CREATE TRIGGER note_change AFTER DELETE OR UPDATE OF admin_id, user_id, customer_id OR TRUNCATE ON sessions
    FOR EACH STATEMENT EXECUTE FUNCTION note_change();
--> statement-breakpoint
-- The owner of an account is no contact in it besides.
CREATE FUNCTION keep_owner_apart() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    account uuid;
BEGIN
    IF TG_TABLE_NAME = 'contacts' THEN
        account := NEW.customer_id;
    ELSE
        account := NEW.id;
    END IF;
    IF EXISTS (SELECT FROM contacts t JOIN customers c ON c.id = t.customer_id WHERE c.id = account AND t.user_id = c.owner_id) THEN
        PERFORM violates('contacts_user_once', 'the owner of an account cannot be a contact in it');
    END IF;
    RETURN NULL;
END $$;
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER owner_apart AFTER INSERT OR UPDATE OF user_id ON contacts DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION keep_owner_apart();
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER owner_apart AFTER UPDATE OF owner_id ON customers DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION keep_owner_apart();

--> statement-breakpoint
-- What a contact may do is told apart further. They keep what they could do.
UPDATE contacts SET permissions = permissions
    || CASE WHEN permissions ? 'profile' THEN '["contacts", "mails"]'::jsonb ELSE '[]' END
    || CASE WHEN permissions ? 'billing' THEN '["quotes", "affiliate"]'::jsonb ELSE '[]' END
    || CASE WHEN permissions ? 'services' THEN '["services.change", "services.access"]'::jsonb ELSE '[]' END
    || CASE WHEN permissions ? 'domains' THEN '["domains.change"]'::jsonb ELSE '[]' END;

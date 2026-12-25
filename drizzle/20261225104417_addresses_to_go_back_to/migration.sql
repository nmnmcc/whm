-- Somebody whose address was changed can take that back with the link that went to the one before. Until that link is
-- gone, the address is still theirs: whoever made the change, or anybody else, cannot take it for another person, who
-- would be in the way of the return. It is looked at after the row is written, when everybody who had the address
-- before has finished, so that nobody slips in beside the change itself.
CREATE FUNCTION keep_addresses_to_go_back_to() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF EXISTS (SELECT FROM tokens WHERE purpose = 'restore' AND email = NEW.email AND user_id <> NEW.id) THEN
        PERFORM violates('users_email_taken', 'somebody else can still go back to this address');
    END IF;
    RETURN NULL;
END $$;
--> statement-breakpoint
CREATE TRIGGER keep_addresses_to_go_back_to AFTER INSERT OR UPDATE OF email ON users FOR EACH ROW
    EXECUTE FUNCTION keep_addresses_to_go_back_to();

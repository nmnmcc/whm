CREATE TABLE "changes" (
	"transaction" xid8 DEFAULT pg_current_xact_id(),
	"relation" text,
	"at" timestamptz DEFAULT now() NOT NULL,
	CONSTRAINT "changes_pkey" PRIMARY KEY("transaction","relation")
);
--> statement-breakpoint
-- Each statement that may change a table leaves a note, also one that another
-- program or a trigger runs.
CREATE FUNCTION note_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    INSERT INTO changes (relation) VALUES (TG_TABLE_NAME) ON CONFLICT DO NOTHING;
    RETURN NULL;
END $$;
--> statement-breakpoint
DO $$
DECLARE
    name text;
BEGIN
    FOR name IN SELECT tablename FROM pg_tables WHERE schemaname = current_schema() AND tablename NOT IN ('changes', 'sessions') LOOP
        EXECUTE format('CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON %I FOR EACH STATEMENT EXECUTE FUNCTION note_change()', name);
    END LOOP;
END $$;
--> statement-breakpoint
-- A new session changes no answer that was given before, as nobody could ask
-- with its token. Neither does one that lasts longer.
CREATE TRIGGER note_change AFTER DELETE OR UPDATE OF admin_id, customer_id, contact_id OR TRUNCATE ON sessions
    FOR EACH STATEMENT EXECUTE FUNCTION note_change();

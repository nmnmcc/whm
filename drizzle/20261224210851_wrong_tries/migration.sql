CREATE TABLE "wrong_tries" (
	"subject" bytea PRIMARY KEY,
	"tries" integer NOT NULL,
	"until" timestamptz NOT NULL
);
--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON wrong_tries FOR EACH STATEMENT EXECUTE FUNCTION note_change();

CREATE TABLE "bank_layouts" (
	"fingerprint" bytea PRIMARY KEY,
	"layout" jsonb NOT NULL
);
--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON bank_layouts FOR EACH STATEMENT EXECUTE FUNCTION note_change();

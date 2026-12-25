CREATE TABLE "provider_balances" (
	"gateway" text PRIMARY KEY,
	"asked_at" timestamptz NOT NULL,
	"holdings" jsonb,
	"told_at" timestamptz,
	"problem" text,
	CONSTRAINT "provider_balances_told" CHECK (("holdings" is null) = ("told_at" is null)),
	CONSTRAINT "provider_balances_answer" CHECK ("holdings" is not null or "problem" is not null)
);
--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON provider_balances FOR EACH STATEMENT EXECUTE FUNCTION note_change();

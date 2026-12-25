CREATE TABLE "books_handed" (
	"entry_id" uuid PRIMARY KEY,
	"handover_id" uuid NOT NULL
);
--> statement-breakpoint
CREATE TABLE "books_handovers" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"month" text NOT NULL,
	"accounts" jsonb NOT NULL,
	"admin_id" uuid,
	"handed_at" timestamptz NOT NULL
);
--> statement-breakpoint
CREATE INDEX "books_handed_handover_id_index" ON "books_handed" ("handover_id");--> statement-breakpoint
CREATE INDEX "books_handovers_month_index" ON "books_handovers" ("month");--> statement-breakpoint
CREATE INDEX "books_handovers_admin_id_index" ON "books_handovers" ("admin_id");--> statement-breakpoint
ALTER TABLE "books_handed" ADD CONSTRAINT "books_handed_handover_id_books_handovers_id_fkey" FOREIGN KEY ("handover_id") REFERENCES "books_handovers"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "books_handovers" ADD CONSTRAINT "books_handovers_admin_id_admins_id_fkey" FOREIGN KEY ("admin_id") REFERENCES "admins"("id") ON DELETE SET NULL;--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON "books_handovers"
  FOR EACH STATEMENT EXECUTE FUNCTION note_change();--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON "books_handed"
  FOR EACH STATEMENT EXECUTE FUNCTION note_change();--> statement-breakpoint
-- What an accountant has stays as it was handed over. Only the note of a payment is still the staff's own: whatever else
-- was wrong is taken out of the books, which is an entry of its own.
CREATE OR REPLACE FUNCTION change_transaction() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    moving text[] := CASE WHEN OLD.admin_id IS NULL OR EXISTS (SELECT FROM books_handed WHERE entry_id = OLD.id)
        THEN '{customer_id,note,is_struck}' ELSE '{customer_id,note,is_struck,paid_on,gateway,reference,fee}' END;
BEGIN
    IF to_jsonb(NEW) - moving IS DISTINCT FROM to_jsonb(OLD) - moving THEN
        PERFORM violates('transactions_append_only', 'transactions are only ever added');
    END IF;
    RETURN NEW;
END $$;

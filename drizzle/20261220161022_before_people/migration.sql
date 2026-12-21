-- What customers and contacts signed in with becomes a record of its own. An
-- address is taken by such a record now, and not by two kinds of them.
DROP TRIGGER claim_email ON customers;
--> statement-breakpoint
DROP TRIGGER claim_email ON contacts;
--> statement-breakpoint
DROP FUNCTION claim_email();
--> statement-breakpoint
DROP TRIGGER note_change ON sessions;
--> statement-breakpoint
-- They sign in again, and ask again for what was sent to them.
DELETE FROM sessions WHERE admin_id IS NULL OR customer_id IS NOT NULL;
--> statement-breakpoint
DELETE FROM tokens WHERE admin_id IS NULL;

CREATE TABLE "payment_links" (
	"joint_payment_id" uuid PRIMARY KEY,
	"digest" bytea NOT NULL,
	"until" date NOT NULL,
	"language" text NOT NULL,
	"sender_id" uuid,
	"note" text NOT NULL,
	"recipient" text,
	"receipt_to" text,
	"created_at" timestamptz NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "payment_links_digest_index" ON "payment_links" ("digest");--> statement-breakpoint
CREATE INDEX "payment_links_sender_id_index" ON "payment_links" ("sender_id");--> statement-breakpoint
ALTER TABLE "payment_links" ADD CONSTRAINT "payment_links_joint_payment_id_joint_payments_id_fkey" FOREIGN KEY ("joint_payment_id") REFERENCES "joint_payments"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "payment_links" ADD CONSTRAINT "payment_links_sender_id_users_id_fkey" FOREIGN KEY ("sender_id") REFERENCES "users"("id") ON DELETE SET NULL;--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON payment_links
  FOR EACH STATEMENT EXECUTE FUNCTION note_change();

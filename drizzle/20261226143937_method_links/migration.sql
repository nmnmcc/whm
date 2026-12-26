CREATE TABLE "method_links" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"customer_id" uuid NOT NULL,
	"digest" bytea NOT NULL,
	"recipient" text NOT NULL,
	"until" date NOT NULL,
	"gateways" jsonb NOT NULL,
	"joint_payment_id" uuid,
	"is_first" boolean NOT NULL,
	"is_automatic" boolean NOT NULL,
	"kept_at" timestamptz,
	"created_at" timestamptz NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "method_links_digest_index" ON "method_links" ("digest");--> statement-breakpoint
CREATE INDEX "method_links_customer_id_index" ON "method_links" ("customer_id");--> statement-breakpoint
CREATE INDEX "method_links_joint_payment_id_index" ON "method_links" ("joint_payment_id");--> statement-breakpoint
ALTER TABLE "method_links" ADD CONSTRAINT "method_links_customer_id_customers_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "method_links" ADD CONSTRAINT "method_links_joint_payment_id_joint_payments_id_fkey" FOREIGN KEY ("joint_payment_id") REFERENCES "joint_payments"("id") ON DELETE SET NULL;--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON "method_links" FOR EACH STATEMENT EXECUTE FUNCTION note_change();
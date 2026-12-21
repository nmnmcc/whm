CREATE TABLE "joint_payment_invoices" (
	"joint_payment_id" uuid,
	"invoice_id" uuid,
	CONSTRAINT "joint_payment_invoices_pkey" PRIMARY KEY("joint_payment_id","invoice_id")
);
--> statement-breakpoint
CREATE TABLE "joint_payments" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"customer_id" uuid NOT NULL,
	"created_at" timestamptz DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "joint_payment_invoices_invoice_id_index" ON "joint_payment_invoices" ("invoice_id");--> statement-breakpoint
CREATE INDEX "joint_payments_customer_id_index" ON "joint_payments" ("customer_id");--> statement-breakpoint
ALTER TABLE "joint_payment_invoices" ADD CONSTRAINT "joint_payment_invoices_joint_payment_id_joint_payments_id_fkey" FOREIGN KEY ("joint_payment_id") REFERENCES "joint_payments"("id");--> statement-breakpoint
ALTER TABLE "joint_payment_invoices" ADD CONSTRAINT "joint_payment_invoices_invoice_id_invoices_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "invoices"("id");--> statement-breakpoint
ALTER TABLE "joint_payments" ADD CONSTRAINT "joint_payments_customer_id_customers_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id");
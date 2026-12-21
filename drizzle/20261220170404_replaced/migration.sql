ALTER TABLE "invoices" ADD COLUMN "replaced_by_id" uuid;--> statement-breakpoint
CREATE INDEX "invoices_replaced_by_id_index" ON "invoices" ("replaced_by_id");--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_replaced_by_id_invoices_id_fkey" FOREIGN KEY ("replaced_by_id") REFERENCES "invoices"("id");--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_replaced" CHECK ("replaced_by_id" is null or "status" in ('cancelled', 'refunded'));
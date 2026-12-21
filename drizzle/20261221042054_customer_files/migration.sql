ALTER TYPE "file_kind" ADD VALUE 'accounts';--> statement-breakpoint
CREATE TABLE "customer_files" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"customer_id" uuid NOT NULL,
	"admin_id" uuid,
	"title" text NOT NULL,
	"name" text NOT NULL,
	"size" bigint NOT NULL,
	"shared" boolean NOT NULL,
	"stored_as" text NOT NULL UNIQUE,
	"store_id" uuid,
	"created_at" timestamptz DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "customer_files_customer_id_id_index" ON "customer_files" ("customer_id","id");--> statement-breakpoint
CREATE INDEX "customer_files_admin_id_index" ON "customer_files" ("admin_id");--> statement-breakpoint
CREATE INDEX "customer_files_store_id_index" ON "customer_files" ("store_id");--> statement-breakpoint
ALTER TABLE "customer_files" ADD CONSTRAINT "customer_files_customer_id_customers_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "customer_files" ADD CONSTRAINT "customer_files_admin_id_admins_id_fkey" FOREIGN KEY ("admin_id") REFERENCES "admins"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "customer_files" ADD CONSTRAINT "customer_files_store_id_stores_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id");
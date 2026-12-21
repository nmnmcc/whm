ALTER TYPE "file_kind" ADD VALUE 'portraits';--> statement-breakpoint
CREATE TABLE "portraits" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"admin_id" uuid NOT NULL UNIQUE,
	"name" text NOT NULL,
	"type" text NOT NULL,
	"size" bigint NOT NULL,
	"stored_as" text NOT NULL UNIQUE,
	"store_id" uuid,
	"created_at" timestamptz DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "portraits_store_id_index" ON "portraits" ("store_id");--> statement-breakpoint
ALTER TABLE "portraits" ADD CONSTRAINT "portraits_admin_id_admins_id_fkey" FOREIGN KEY ("admin_id") REFERENCES "admins"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "portraits" ADD CONSTRAINT "portraits_store_id_stores_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id");
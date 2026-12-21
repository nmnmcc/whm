CREATE TYPE "file_kind" AS ENUM('attachments', 'mails', 'downloads', 'pictures', 'look');--> statement-breakpoint
CREATE TABLE "file_homes" (
	"kind" "file_kind" PRIMARY KEY,
	"store_id" uuid NOT NULL
);
--> statement-breakpoint
CREATE TABLE "stores" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"name" text NOT NULL CONSTRAINT "stores_name_taken" UNIQUE,
	"endpoint" text NOT NULL,
	"region" text NOT NULL,
	"bucket" text NOT NULL,
	"prefix" text NOT NULL,
	"path_style" boolean NOT NULL,
	"access_key" text NOT NULL,
	"secret_key" bytea NOT NULL,
	"created_at" timestamptz DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "attachments" ADD COLUMN "store_id" uuid;--> statement-breakpoint
ALTER TABLE "downloads" ADD COLUMN "store_id" uuid;--> statement-breakpoint
ALTER TABLE "pictures" ADD COLUMN "store_id" uuid;--> statement-breakpoint
ALTER TABLE "template_files" ADD COLUMN "store_id" uuid;--> statement-breakpoint
CREATE INDEX "attachments_store_id_index" ON "attachments" ("store_id");--> statement-breakpoint
CREATE INDEX "downloads_store_id_index" ON "downloads" ("store_id");--> statement-breakpoint
CREATE INDEX "pictures_store_id_index" ON "pictures" ("store_id");--> statement-breakpoint
CREATE INDEX "template_files_store_id_index" ON "template_files" ("store_id");--> statement-breakpoint
ALTER TABLE "attachments" ADD CONSTRAINT "attachments_store_id_stores_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id");--> statement-breakpoint
ALTER TABLE "downloads" ADD CONSTRAINT "downloads_store_id_stores_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id");--> statement-breakpoint
ALTER TABLE "pictures" ADD CONSTRAINT "pictures_store_id_stores_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id");--> statement-breakpoint
ALTER TABLE "file_homes" ADD CONSTRAINT "file_homes_store_id_stores_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id");--> statement-breakpoint
ALTER TABLE "template_files" ADD CONSTRAINT "template_files_store_id_stores_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id");--> statement-breakpoint
ALTER TABLE "downloads" ADD CONSTRAINT "downloads_store" CHECK ("store_id" is null or "stored_as" is not null);
ALTER TABLE "project_files" ADD COLUMN "store_id" uuid;--> statement-breakpoint
CREATE INDEX "project_files_store_id_index" ON "project_files" ("store_id");--> statement-breakpoint
ALTER TABLE "project_files" ADD CONSTRAINT "project_files_store_id_stores_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id");
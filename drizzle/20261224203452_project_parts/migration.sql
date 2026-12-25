ALTER TABLE "project_files" ADD COLUMN "message_id" uuid;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "shown" jsonb;--> statement-breakpoint
CREATE INDEX "project_files_message_id_index" ON "project_files" ("message_id");--> statement-breakpoint
ALTER TABLE "project_files" ADD CONSTRAINT "project_files_message_id_project_messages_id_fkey" FOREIGN KEY ("message_id") REFERENCES "project_messages"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_due" CHECK ("due_on" is null or "due_on" >= "starts_on");
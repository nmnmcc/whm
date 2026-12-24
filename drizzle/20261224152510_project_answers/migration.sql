ALTER TABLE "project_files" ADD COLUMN "is_staff" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "project_files" ALTER COLUMN "is_staff" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "project_files" ADD COLUMN "contact_id" uuid;--> statement-breakpoint
ALTER TABLE "project_messages" ADD COLUMN "is_staff" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "project_messages" ALTER COLUMN "is_staff" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "project_messages" ADD COLUMN "contact_id" uuid;--> statement-breakpoint
ALTER TABLE "project_messages" ADD COLUMN "answer" jsonb;--> statement-breakpoint
ALTER TABLE "project_tasks" ADD COLUMN "is_for_customer" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "project_tasks" ADD COLUMN "checklist" jsonb DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "service_id" uuid;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "draft" text;--> statement-breakpoint
CREATE INDEX "projects_service_id_index" ON "projects" ("service_id");--> statement-breakpoint
ALTER TABLE "project_files" ADD CONSTRAINT "project_files_contact_id_contacts_id_fkey" FOREIGN KEY ("contact_id") REFERENCES "contacts"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "project_messages" ADD CONSTRAINT "project_messages_contact_id_contacts_id_fkey" FOREIGN KEY ("contact_id") REFERENCES "contacts"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_service_id_services_id_fkey" FOREIGN KEY ("service_id") REFERENCES "services"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "project_messages" ADD CONSTRAINT "project_messages_author" CHECK ("is_staff" or "to_customer");--> statement-breakpoint
ALTER TABLE "project_messages" ADD CONSTRAINT "project_messages_answer" CHECK ("answer" is null or not "is_staff");--> statement-breakpoint
ALTER TABLE "project_tasks" ADD CONSTRAINT "project_tasks_holder" CHECK (not "is_for_customer" or "assignee_id" is null);
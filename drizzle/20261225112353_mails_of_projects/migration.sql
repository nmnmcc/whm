ALTER TABLE "email_logs" ADD COLUMN "project_id" uuid;--> statement-breakpoint
CREATE INDEX "email_logs_project_id_index" ON "email_logs" ("project_id");--> statement-breakpoint
UPDATE email_logs SET project_id = project_messages.project_id FROM project_messages
  WHERE email_logs.names ? project_messages.id::text;--> statement-breakpoint
-- What a mail tells of a project goes when the project goes.
ALTER TABLE email_logs ADD CONSTRAINT email_logs_project_id_projects_id_fkey
  FOREIGN KEY (project_id) REFERENCES projects (id) ON DELETE CASCADE;

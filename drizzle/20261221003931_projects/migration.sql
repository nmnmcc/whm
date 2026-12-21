CREATE TYPE "project_meaning" AS ENUM('open', 'done');--> statement-breakpoint
CREATE TABLE "project_files" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"project_id" uuid NOT NULL,
	"admin_id" uuid,
	"name" text NOT NULL,
	"size" bigint NOT NULL,
	"stored_as" text NOT NULL UNIQUE,
	"created_at" timestamptz DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "project_invoices" (
	"project_id" uuid,
	"invoice_id" uuid,
	CONSTRAINT "project_invoices_pkey" PRIMARY KEY("project_id","invoice_id")
);
--> statement-breakpoint
CREATE TABLE "project_messages" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"project_id" uuid NOT NULL,
	"admin_id" uuid,
	"message" text NOT NULL,
	"to_customer" boolean NOT NULL,
	"created_at" timestamptz DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "project_statuses" (
	"id" text PRIMARY KEY DEFAULT uuidv7(),
	"name" jsonb NOT NULL,
	"hue" text,
	"meaning" "project_meaning" NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "project_statuses_name" CHECK ("id" in ('open', 'done') or "name" <> '{}'),
	CONSTRAINT "project_statuses_meaning" CHECK (case "id" when 'open' then "meaning" = 'open' when 'done' then "meaning" = 'done' else true end)
);
--> statement-breakpoint
CREATE TABLE "project_tasks" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"project_id" uuid NOT NULL,
	"title" text NOT NULL,
	"assignee_id" uuid,
	"due_on" date,
	"position" integer DEFAULT 0 NOT NULL,
	"done_at" timestamptz,
	"created_at" timestamptz DEFAULT now() NOT NULL,
	CONSTRAINT "project_tasks_id_project_id_unique" UNIQUE("id","project_id")
);
--> statement-breakpoint
CREATE TABLE "project_tickets" (
	"project_id" uuid,
	"ticket_id" uuid,
	CONSTRAINT "project_tickets_pkey" PRIMARY KEY("project_id","ticket_id")
);
--> statement-breakpoint
CREATE TABLE "project_watchers" (
	"project_id" uuid,
	"admin_id" uuid,
	CONSTRAINT "project_watchers_pkey" PRIMARY KEY("project_id","admin_id")
);
--> statement-breakpoint
CREATE TABLE "projects" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"title" text NOT NULL,
	"customer_id" uuid,
	"assignee_id" uuid,
	"status" text DEFAULT 'open' NOT NULL,
	"due_on" date,
	"created_at" timestamptz DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "task_lists" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"name" text NOT NULL,
	"tasks" jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "time_entries" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"project_id" uuid NOT NULL,
	"task_id" uuid,
	"admin_id" uuid,
	"started_at" timestamptz NOT NULL,
	"ended_at" timestamptz,
	"billable_id" uuid,
	"created_at" timestamptz DEFAULT now() NOT NULL,
	CONSTRAINT "time_entries_order" CHECK ("ended_at" is null or "ended_at" > "started_at"),
	CONSTRAINT "time_entries_billed_ended" CHECK ("billable_id" is null or "ended_at" is not null)
);
--> statement-breakpoint
CREATE INDEX "activities_project" ON "activities" (("activity"->>'projectId'),"id") WHERE "activity" ? 'projectId';--> statement-breakpoint
CREATE INDEX "project_files_project_id_index" ON "project_files" ("project_id");--> statement-breakpoint
CREATE INDEX "project_invoices_invoice_id_index" ON "project_invoices" ("invoice_id");--> statement-breakpoint
CREATE INDEX "project_messages_project_id_id_index" ON "project_messages" ("project_id","id");--> statement-breakpoint
CREATE INDEX "project_tasks_project_id_position_index" ON "project_tasks" ("project_id","position");--> statement-breakpoint
CREATE INDEX "project_tasks_assignee_id_index" ON "project_tasks" ("assignee_id");--> statement-breakpoint
CREATE INDEX "project_tickets_ticket_id_index" ON "project_tickets" ("ticket_id");--> statement-breakpoint
CREATE INDEX "project_watchers_admin_id_index" ON "project_watchers" ("admin_id");--> statement-breakpoint
CREATE INDEX "projects_customer_id_id_index" ON "projects" ("customer_id","id");--> statement-breakpoint
CREATE INDEX "projects_assignee_id_index" ON "projects" ("assignee_id");--> statement-breakpoint
CREATE INDEX "projects_status_index" ON "projects" ("status");--> statement-breakpoint
CREATE INDEX "time_entries_project_id_started_at_index" ON "time_entries" ("project_id","started_at");--> statement-breakpoint
CREATE INDEX "time_entries_task_id_index" ON "time_entries" ("task_id");--> statement-breakpoint
CREATE INDEX "time_entries_billable_id_index" ON "time_entries" ("billable_id");--> statement-breakpoint
CREATE UNIQUE INDEX "time_entries_one_running" ON "time_entries" ("admin_id") WHERE "ended_at" is null;--> statement-breakpoint
ALTER TABLE "project_files" ADD CONSTRAINT "project_files_project_id_projects_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "project_files" ADD CONSTRAINT "project_files_admin_id_admins_id_fkey" FOREIGN KEY ("admin_id") REFERENCES "admins"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "project_invoices" ADD CONSTRAINT "project_invoices_project_id_projects_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "project_invoices" ADD CONSTRAINT "project_invoices_invoice_id_invoices_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "invoices"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "project_messages" ADD CONSTRAINT "project_messages_project_id_projects_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "project_messages" ADD CONSTRAINT "project_messages_admin_id_admins_id_fkey" FOREIGN KEY ("admin_id") REFERENCES "admins"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "project_tasks" ADD CONSTRAINT "project_tasks_project_id_projects_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "project_tasks" ADD CONSTRAINT "project_tasks_assignee_id_admins_id_fkey" FOREIGN KEY ("assignee_id") REFERENCES "admins"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "project_tickets" ADD CONSTRAINT "project_tickets_project_id_projects_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "project_tickets" ADD CONSTRAINT "project_tickets_ticket_id_tickets_id_fkey" FOREIGN KEY ("ticket_id") REFERENCES "tickets"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "project_watchers" ADD CONSTRAINT "project_watchers_project_id_projects_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "project_watchers" ADD CONSTRAINT "project_watchers_admin_id_admins_id_fkey" FOREIGN KEY ("admin_id") REFERENCES "admins"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_customer_id_customers_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id");--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_assignee_id_admins_id_fkey" FOREIGN KEY ("assignee_id") REFERENCES "admins"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_status_project_statuses_id_fkey" FOREIGN KEY ("status") REFERENCES "project_statuses"("id");--> statement-breakpoint
ALTER TABLE "time_entries" ADD CONSTRAINT "time_entries_project_id_projects_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "time_entries" ADD CONSTRAINT "time_entries_admin_id_admins_id_fkey" FOREIGN KEY ("admin_id") REFERENCES "admins"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "time_entries" ADD CONSTRAINT "time_entries_billable_id_billables_id_fkey" FOREIGN KEY ("billable_id") REFERENCES "billables"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "time_entries" ADD CONSTRAINT "time_entries_task" FOREIGN KEY ("task_id","project_id") REFERENCES "project_tasks"("id","project_id");
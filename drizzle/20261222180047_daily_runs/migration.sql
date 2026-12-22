CREATE TYPE "daily_cause" AS ENUM('hour', 'staff', 'command');--> statement-breakpoint
ALTER TYPE "daily_task" ADD VALUE 'sweep' BEFORE 'move';--> statement-breakpoint
CREATE TABLE "daily_results" (
	"run_id" uuid,
	"task" "daily_task",
	"counted" integer NOT NULL,
	"ended_at" timestamptz NOT NULL,
	"took" integer NOT NULL,
	CONSTRAINT "daily_results_pkey" PRIMARY KEY("run_id","task")
);
--> statement-breakpoint
CREATE TABLE "daily_runs" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"day" date NOT NULL,
	"cause" "daily_cause" NOT NULL,
	"admin_id" uuid,
	"program" text,
	"tasks" jsonb,
	"ordered_at" timestamptz NOT NULL,
	"began_at" timestamptz,
	"ended_at" timestamptz,
	CONSTRAINT "daily_runs_whole_at_its_hour" CHECK ("cause" <> 'hour' or "tasks" is null),
	CONSTRAINT "daily_runs_has_tasks" CHECK ("tasks" is null or jsonb_array_length("tasks") > 0),
	CONSTRAINT "daily_runs_staff" CHECK ("cause" = 'staff' or num_nonnulls("admin_id", "program") = 0),
	CONSTRAINT "daily_runs_began_before_it_ended" CHECK ("ended_at" is null or "began_at" is not null)
);
--> statement-breakpoint
ALTER TABLE "daily_entries" DROP CONSTRAINT "daily_entries_day_daily_days_day_fkey";--> statement-breakpoint
DROP TABLE "daily_days";--> statement-breakpoint
DROP INDEX "daily_entries_day_id_index";--> statement-breakpoint
ALTER TABLE "daily_entries" ADD COLUMN "run_id" uuid NOT NULL;--> statement-breakpoint
ALTER TABLE "daily_entries" DROP CONSTRAINT "daily_entries_once";--> statement-breakpoint
ALTER TABLE "daily_entries" DROP COLUMN "day";--> statement-breakpoint
ALTER TABLE "daily_entries" ADD CONSTRAINT "daily_entries_once" UNIQUE NULLS NOT DISTINCT("run_id","task","customer_id","invoice_id","order_id","service_id","domain_id");--> statement-breakpoint
CREATE INDEX "daily_entries_run_id_id_index" ON "daily_entries" ("run_id","id");--> statement-breakpoint
CREATE INDEX "daily_results_task_run_id_index" ON "daily_results" ("task","run_id");--> statement-breakpoint
CREATE UNIQUE INDEX "daily_runs_once_at_its_hour" ON "daily_runs" ("day") WHERE "cause" = 'hour';--> statement-breakpoint
ALTER TABLE "daily_entries" ADD CONSTRAINT "daily_entries_run_id_daily_runs_id_fkey" FOREIGN KEY ("run_id") REFERENCES "daily_runs"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "daily_results" ADD CONSTRAINT "daily_results_run_id_daily_runs_id_fkey" FOREIGN KEY ("run_id") REFERENCES "daily_runs"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "daily_runs" ADD CONSTRAINT "daily_runs_admin_id_admins_id_fkey" FOREIGN KEY ("admin_id") REFERENCES "admins"("id") ON DELETE SET NULL;
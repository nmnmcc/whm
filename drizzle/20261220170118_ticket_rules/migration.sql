CREATE TYPE "plan_limit" AS ENUM('always', 'until_reply', 'until_change');--> statement-breakpoint
CREATE TYPE "plan_state" AS ENUM('planned', 'done', 'dropped', 'failed');--> statement-breakpoint
CREATE TABLE "ticket_plans" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"ticket_id" uuid NOT NULL,
	"planner_id" uuid,
	"due_at" timestamptz NOT NULL,
	"limit" "plan_limit" NOT NULL,
	"since" uuid NOT NULL,
	"department_id" uuid,
	"status" text,
	"priority" "priority",
	"pinned" boolean,
	"note" text NOT NULL,
	"answer" text NOT NULL,
	"assignee_id" uuid,
	"state" "plan_state" DEFAULT 'planned'::"plan_state" NOT NULL,
	"tried_at" timestamptz,
	"trouble" jsonb,
	CONSTRAINT "ticket_plans_failed" CHECK ("state" <> 'failed' or "trouble" is not null)
);
--> statement-breakpoint
CREATE TABLE "ticket_rule_departments" (
	"rule_id" uuid,
	"department_id" uuid,
	CONSTRAINT "ticket_rule_departments_pkey" PRIMARY KEY("rule_id","department_id")
);
--> statement-breakpoint
CREATE TABLE "ticket_rule_readers" (
	"rule_id" uuid,
	"admin_id" uuid,
	CONSTRAINT "ticket_rule_readers_pkey" PRIMARY KEY("rule_id","admin_id")
);
--> statement-breakpoint
CREATE TABLE "ticket_rule_runs" (
	"rule_id" uuid,
	"ticket_id" uuid,
	CONSTRAINT "ticket_rule_runs_pkey" PRIMARY KEY("rule_id","ticket_id")
);
--> statement-breakpoint
CREATE TABLE "ticket_rule_statuses" (
	"rule_id" uuid,
	"status" text,
	CONSTRAINT "ticket_rule_statuses_pkey" PRIMARY KEY("rule_id","status")
);
--> statement-breakpoint
CREATE TABLE "ticket_rules" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"name" text NOT NULL,
	"priorities" jsonb NOT NULL,
	"silent_minutes" integer NOT NULL,
	"department_id" uuid,
	"status" text,
	"priority" "priority",
	"pinned" boolean,
	"note" text NOT NULL,
	"answer" text NOT NULL,
	"assignee_id" uuid,
	"tells_department" boolean NOT NULL,
	"created_at" timestamptz DEFAULT now() NOT NULL,
	CONSTRAINT "ticket_rules_silent_minutes" CHECK ("silent_minutes" > 0)
);
--> statement-breakpoint
ALTER TABLE "tickets" RENAME COLUMN "flagged" TO "pinned";--> statement-breakpoint
DROP INDEX "tickets_open";--> statement-breakpoint
ALTER TABLE "tickets" ALTER COLUMN "status" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "tickets" ALTER COLUMN "status" SET DATA TYPE text USING "status"::text;--> statement-breakpoint
ALTER TABLE "tickets" ALTER COLUMN "status" SET DEFAULT 'open';--> statement-breakpoint
CREATE INDEX "ticket_plans_ticket_id_due_at_index" ON "ticket_plans" ("ticket_id","due_at");--> statement-breakpoint
CREATE INDEX "ticket_plans_open" ON "ticket_plans" ("due_at") WHERE "state" = 'planned';--> statement-breakpoint
CREATE INDEX "ticket_rule_runs_ticket_id_index" ON "ticket_rule_runs" ("ticket_id");--> statement-breakpoint
CREATE INDEX "tickets_status_last_reply_at_index" ON "tickets" ("status","last_reply_at");--> statement-breakpoint
ALTER TABLE "ticket_plans" ADD CONSTRAINT "ticket_plans_ticket_id_tickets_id_fkey" FOREIGN KEY ("ticket_id") REFERENCES "tickets"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "ticket_plans" ADD CONSTRAINT "ticket_plans_planner_id_admins_id_fkey" FOREIGN KEY ("planner_id") REFERENCES "admins"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "ticket_plans" ADD CONSTRAINT "ticket_plans_department_id_departments_id_fkey" FOREIGN KEY ("department_id") REFERENCES "departments"("id");--> statement-breakpoint
ALTER TABLE "ticket_plans" ADD CONSTRAINT "ticket_plans_status_ticket_statuses_id_fkey" FOREIGN KEY ("status") REFERENCES "ticket_statuses"("id");--> statement-breakpoint
ALTER TABLE "ticket_plans" ADD CONSTRAINT "ticket_plans_assignee_id_admins_id_fkey" FOREIGN KEY ("assignee_id") REFERENCES "admins"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "ticket_rule_departments" ADD CONSTRAINT "ticket_rule_departments_rule_id_ticket_rules_id_fkey" FOREIGN KEY ("rule_id") REFERENCES "ticket_rules"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "ticket_rule_departments" ADD CONSTRAINT "ticket_rule_departments_department_id_departments_id_fkey" FOREIGN KEY ("department_id") REFERENCES "departments"("id");--> statement-breakpoint
ALTER TABLE "ticket_rule_readers" ADD CONSTRAINT "ticket_rule_readers_rule_id_ticket_rules_id_fkey" FOREIGN KEY ("rule_id") REFERENCES "ticket_rules"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "ticket_rule_readers" ADD CONSTRAINT "ticket_rule_readers_admin_id_admins_id_fkey" FOREIGN KEY ("admin_id") REFERENCES "admins"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "ticket_rule_runs" ADD CONSTRAINT "ticket_rule_runs_rule_id_ticket_rules_id_fkey" FOREIGN KEY ("rule_id") REFERENCES "ticket_rules"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "ticket_rule_runs" ADD CONSTRAINT "ticket_rule_runs_ticket_id_tickets_id_fkey" FOREIGN KEY ("ticket_id") REFERENCES "tickets"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "ticket_rule_statuses" ADD CONSTRAINT "ticket_rule_statuses_rule_id_ticket_rules_id_fkey" FOREIGN KEY ("rule_id") REFERENCES "ticket_rules"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "ticket_rule_statuses" ADD CONSTRAINT "ticket_rule_statuses_status_ticket_statuses_id_fkey" FOREIGN KEY ("status") REFERENCES "ticket_statuses"("id");--> statement-breakpoint
ALTER TABLE "ticket_rules" ADD CONSTRAINT "ticket_rules_department_id_departments_id_fkey" FOREIGN KEY ("department_id") REFERENCES "departments"("id");--> statement-breakpoint
ALTER TABLE "ticket_rules" ADD CONSTRAINT "ticket_rules_status_ticket_statuses_id_fkey" FOREIGN KEY ("status") REFERENCES "ticket_statuses"("id");--> statement-breakpoint
ALTER TABLE "ticket_rules" ADD CONSTRAINT "ticket_rules_assignee_id_admins_id_fkey" FOREIGN KEY ("assignee_id") REFERENCES "admins"("id");--> statement-breakpoint
ALTER TABLE "tickets" ADD CONSTRAINT "tickets_status_ticket_statuses_id_fkey" FOREIGN KEY ("status") REFERENCES "ticket_statuses"("id");--> statement-breakpoint
DROP TYPE "ticket_status";
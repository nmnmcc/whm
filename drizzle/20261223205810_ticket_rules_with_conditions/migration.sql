CREATE TYPE "ticket_sharing" AS ENUM('InTurn', 'FewestOpen');
--> statement-breakpoint
ALTER TABLE "ticket_plans" ADD COLUMN "sharing" "ticket_sharing";
--> statement-breakpoint
ALTER TABLE "ticket_plans" ADD COLUMN "tags" jsonb DEFAULT '[]' NOT NULL;
--> statement-breakpoint
ALTER TABLE "ticket_plans" ADD CONSTRAINT "ticket_plans_given_once" CHECK (num_nonnulls("assignee_id", "sharing") < 2);
--> statement-breakpoint
ALTER TABLE "ticket_rules" ADD COLUMN "enabled" boolean DEFAULT true NOT NULL;
--> statement-breakpoint
ALTER TABLE "ticket_rules" ALTER COLUMN "enabled" DROP DEFAULT;
--> statement-breakpoint
ALTER TABLE "ticket_rules" ADD COLUMN "position" integer;
--> statement-breakpoint
ALTER TABLE "ticket_rules" ADD COLUMN "conditions" jsonb;
--> statement-breakpoint
ALTER TABLE "ticket_rules" ADD COLUMN "sharing" "ticket_sharing";
--> statement-breakpoint
ALTER TABLE "ticket_rules" ADD COLUMN "tags" jsonb DEFAULT '[]' NOT NULL;
--> statement-breakpoint
ALTER TABLE "ticket_rules" ADD CONSTRAINT "ticket_rules_given_once" CHECK (num_nonnulls("assignee_id", "sharing") < 2);
--> statement-breakpoint
ALTER TABLE "ticket_rules" RENAME COLUMN "created_at" TO "since";
--> statement-breakpoint
-- What a rule asked for in columns and tables of its own becomes conditions.
UPDATE "ticket_rules" SET
  "position" = (SELECT count(*) FROM "ticket_rules" AS "older" WHERE "older"."id" <= "ticket_rules"."id"),
  "conditions" = jsonb_build_object('needs', 'all', 'of',
    jsonb_build_array(jsonb_build_object('_tag', 'Silence', 'isNot', false, 'minutes', "silent_minutes", 'inWorkTime', false))
    || CASE WHEN "priorities" = '[]' THEN '[]'
      ELSE jsonb_build_array(jsonb_build_object('_tag', 'Priority', 'isNot', false, 'priorities', "priorities")) END
    || coalesce((SELECT jsonb_build_array(jsonb_build_object('_tag', 'Department', 'isNot', false, 'departments', jsonb_agg("department_id")))
      FROM "ticket_rule_departments" WHERE "rule_id" = "ticket_rules"."id" HAVING count(*) > 0), '[]')
    || coalesce((SELECT jsonb_build_array(jsonb_build_object('_tag', 'Status', 'isNot', false, 'ticketStatuses', jsonb_agg("status")))
      FROM "ticket_rule_statuses" WHERE "rule_id" = "ticket_rules"."id" HAVING count(*) > 0), '[]'));
--> statement-breakpoint
ALTER TABLE "ticket_rules" ALTER COLUMN "position" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "ticket_rules" ALTER COLUMN "conditions" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "ticket_rules" DROP CONSTRAINT "ticket_rules_silent_minutes";
--> statement-breakpoint
ALTER TABLE "ticket_rules" DROP COLUMN "priorities";
--> statement-breakpoint
ALTER TABLE "ticket_rules" DROP COLUMN "silent_minutes";
--> statement-breakpoint
DROP TABLE "ticket_rule_departments";
--> statement-breakpoint
DROP TABLE "ticket_rule_statuses";
--> statement-breakpoint
ALTER TABLE "ticket_rule_runs" DROP CONSTRAINT "ticket_rule_runs_pkey";
--> statement-breakpoint
ALTER TABLE "ticket_rule_runs" ADD COLUMN "id" uuid PRIMARY KEY DEFAULT uuidv7();
--> statement-breakpoint
ALTER TABLE "ticket_rule_runs" ADD COLUMN "ran_at" timestamptz DEFAULT now() NOT NULL;
--> statement-breakpoint
ALTER TABLE "ticket_rule_runs" ALTER COLUMN "ran_at" DROP DEFAULT;
--> statement-breakpoint
ALTER TABLE "ticket_rule_runs" ADD COLUMN "is_over" boolean DEFAULT false NOT NULL;
--> statement-breakpoint
CREATE UNIQUE INDEX "ticket_rule_runs_done" ON "ticket_rule_runs" ("rule_id","ticket_id") WHERE not "is_over";
--> statement-breakpoint
CREATE INDEX "ticket_rule_runs_rule_id_ran_at_index" ON "ticket_rule_runs" ("rule_id","ran_at");
--> statement-breakpoint
CREATE TRIGGER refer_in_conditions AFTER INSERT OR UPDATE OF conditions ON ticket_rules FOR EACH ROW
  EXECUTE FUNCTION refer_in_conditions('groups', 'customer_groups', 'departments', 'departments', 'products', 'products',
    'ticketStatuses', 'ticket_statuses', 'admins', 'admins');
--> statement-breakpoint
CREATE OR REPLACE FUNCTION keep_named() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    named jsonpath := format('$.**.%I[*] ? (@ == "%s")', TG_ARGV[0], OLD.id);
BEGIN
    IF EXISTS (SELECT FROM hooks WHERE conditions @? named)
        OR EXISTS (SELECT FROM ticket_rules WHERE conditions @? named)
        OR EXISTS (SELECT FROM follow_ups WHERE conditions @? named)
        OR EXISTS (SELECT FROM campaigns WHERE status IN ('draft', 'scheduled') AND conditions @? named) THEN
        PERFORM violates('in_use', 'a condition names this');
    END IF;
    RETURN NULL;
END $$;
--> statement-breakpoint
CREATE TRIGGER keep_named AFTER DELETE ON admins FOR EACH ROW EXECUTE FUNCTION keep_named('admins');

ALTER TABLE "time_entries" DROP CONSTRAINT "time_entries_order";--> statement-breakpoint
ALTER TABLE "time_entries" DROP CONSTRAINT "time_entries_billed_ended";--> statement-breakpoint
DROP INDEX "time_entries_project_id_started_at_index";--> statement-breakpoint
DROP INDEX "time_entries_one_running";--> statement-breakpoint
ALTER TABLE "time_entries" ADD COLUMN "worked_on" date;--> statement-breakpoint
ALTER TABLE "time_entries" ADD COLUMN "minutes" integer;--> statement-breakpoint
ALTER TABLE "time_entries" ADD COLUMN "note" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "time_entries" ADD COLUMN "is_charged" boolean DEFAULT true NOT NULL;--> statement-breakpoint
UPDATE time_entries SET
    worked_on = (started_at AT TIME ZONE 'UTC')::date,
    minutes = greatest(1, round(extract(epoch FROM ended_at - started_at) / 60));--> statement-breakpoint
ALTER TABLE "time_entries" ALTER COLUMN "worked_on" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "time_entries" DROP COLUMN "ended_at";--> statement-breakpoint
ALTER TABLE "time_entries" ALTER COLUMN "started_at" DROP NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "time_entries_one_running" ON "time_entries" ("admin_id") WHERE "minutes" is null;--> statement-breakpoint
CREATE INDEX "time_entries_project_id_worked_on_index" ON "time_entries" ("project_id","worked_on");--> statement-breakpoint
ALTER TABLE "time_entries" ADD CONSTRAINT "time_entries_some" CHECK ("minutes" > 0);--> statement-breakpoint
ALTER TABLE "time_entries" ADD CONSTRAINT "time_entries_known" CHECK ("minutes" is not null or "started_at" is not null);--> statement-breakpoint
ALTER TABLE "time_entries" ADD CONSTRAINT "time_entries_billable" CHECK ("billable_id" is null or ("minutes" is not null and "is_charged"));;--> statement-breakpoint
-- Time that was billed stays with its project, unless the account of the
-- project was erased: what it was billed as stays in the books.
CREATE OR REPLACE FUNCTION keep_billed_time() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        IF OLD.billable_id IS NOT NULL
                AND NOT is_erased((SELECT customer_id FROM projects WHERE id = OLD.project_id)) THEN
            PERFORM violates('time_entries_billed', 'time that was billed stays');
        END IF;
        RETURN OLD;
    END IF;
    IF OLD.billable_id IS NOT NULL AND (
        (NEW.project_id, NEW.worked_on, NEW.started_at, NEW.minutes)
            IS DISTINCT FROM (OLD.project_id, OLD.worked_on, OLD.started_at, OLD.minutes)
        OR (NEW.billable_id IS NOT NULL AND NEW.billable_id <> OLD.billable_id)
    ) THEN
        PERFORM violates('time_entries_billed', 'time that was billed stays as it was billed');
    END IF;
    RETURN NEW;
END $$;

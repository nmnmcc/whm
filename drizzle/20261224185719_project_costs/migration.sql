ALTER TABLE "projects" DROP CONSTRAINT "projects_agreed";--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "starts_on" date DEFAULT current_date NOT NULL;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "terms" jsonb DEFAULT '{"_tag":"Hours","rate":null}' NOT NULL;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "hours" double precision;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "billable_id" uuid;--> statement-breakpoint
ALTER TABLE "projects" DROP COLUMN "rate";--> statement-breakpoint
ALTER TABLE "projects" DROP COLUMN "limit";--> statement-breakpoint
CREATE INDEX "projects_billable_id_index" ON "projects" ("billable_id");--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_billable_id_billables_id_fkey" FOREIGN KEY ("billable_id") REFERENCES "billables"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_priced" CHECK ("customer_id" is not null or "terms" ->> '_tag' = 'Free' or "terms" = '{"_tag": "Hours", "rate": null}');--> statement-breakpoint
-- What was begun already began when it was written down, and not after it was due.
UPDATE "projects" SET "starts_on" = least("created_at"::date, "due_on");
--> statement-breakpoint
-- A price that was billed stays as it was billed, and so does its project. It
-- can be billed again once what it was billed as is gone.
CREATE FUNCTION keep_billed_project() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        IF OLD.billable_id IS NOT NULL THEN
            PERFORM violates('projects_billed', 'a project whose price was billed stays');
        END IF;
        RETURN OLD;
    END IF;
    IF OLD.billable_id IS NOT NULL AND NEW.billable_id IS NOT NULL
        AND (NEW.terms, NEW.billable_id) IS DISTINCT FROM (OLD.terms, OLD.billable_id) THEN
        PERFORM violates('projects_billed', 'a price that was billed stays as it was billed');
    END IF;
    RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER keep_billed BEFORE UPDATE OR DELETE ON projects FOR EACH ROW EXECUTE FUNCTION keep_billed_project();

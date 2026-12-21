-- Time of a task that is removed stays with its project, which only forgets the task.
ALTER TABLE time_entries DROP CONSTRAINT time_entries_task;--> statement-breakpoint
ALTER TABLE time_entries ADD CONSTRAINT time_entries_task FOREIGN KEY (task_id, project_id)
  REFERENCES project_tasks (id, project_id) ON DELETE SET NULL (task_id);--> statement-breakpoint
-- wsctl gives these by itself, so they are there from the beginning. Its catalogs have the names.
INSERT INTO project_statuses (id, name, meaning, position) VALUES ('open', '{}', 'open', 0), ('done', '{}', 'done', 1);--> statement-breakpoint
-- Time that was billed stays as it was billed, and so does its project. It
-- can be billed again once what it was billed as is gone.
CREATE FUNCTION keep_billed_time() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        IF OLD.billable_id IS NOT NULL THEN
            PERFORM violates('time_entries_billed', 'time that was billed stays');
        END IF;
        RETURN OLD;
    END IF;
    IF OLD.billable_id IS NOT NULL AND (
        (NEW.project_id, NEW.started_at, NEW.ended_at) IS DISTINCT FROM (OLD.project_id, OLD.started_at, OLD.ended_at)
        OR (NEW.billable_id IS NOT NULL AND NEW.billable_id <> OLD.billable_id)
    ) THEN
        PERFORM violates('time_entries_billed', 'time that was billed stays as it was billed');
    END IF;
    RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER keep_billed BEFORE UPDATE OR DELETE ON time_entries FOR EACH ROW EXECUTE FUNCTION keep_billed_time();--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON project_statuses
  FOR EACH STATEMENT EXECUTE FUNCTION note_change();--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON projects
  FOR EACH STATEMENT EXECUTE FUNCTION note_change();--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON project_watchers
  FOR EACH STATEMENT EXECUTE FUNCTION note_change();--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON project_tasks
  FOR EACH STATEMENT EXECUTE FUNCTION note_change();--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON time_entries
  FOR EACH STATEMENT EXECUTE FUNCTION note_change();--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON project_messages
  FOR EACH STATEMENT EXECUTE FUNCTION note_change();--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON project_files
  FOR EACH STATEMENT EXECUTE FUNCTION note_change();--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON project_tickets
  FOR EACH STATEMENT EXECUTE FUNCTION note_change();--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON project_invoices
  FOR EACH STATEMENT EXECUTE FUNCTION note_change();--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON task_lists
  FOR EACH STATEMENT EXECUTE FUNCTION note_change();

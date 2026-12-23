CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON daily_runs
  FOR EACH STATEMENT EXECUTE FUNCTION note_change();
--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON daily_results
  FOR EACH STATEMENT EXECUTE FUNCTION note_change();
--> statement-breakpoint
-- All of the daily work was ordered and done until now.
UPDATE "activities" SET "activity" = "activity" || '{"tasks": null}'
WHERE "activity" ->> '_tag' IN ('DailyWorkOrdered', 'DailyWorkDone');

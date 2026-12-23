-- What happened to a server says which one it was. One that is gone has no history.
UPDATE "activities" SET "activity" = "activity" || jsonb_build_object('serverId', "servers"."id")
  FROM "servers"
  WHERE "activity" ->> '_tag' IN ('ServerSilent', 'ServerAnswering', 'ServerEntered') AND "servers"."name" = "activity" ->> 'name';--> statement-breakpoint
DELETE FROM "activities"
  WHERE "activity" ->> '_tag' IN ('ServerSilent', 'ServerAnswering', 'ServerEntered') AND NOT "activity" ? 'serverId';--> statement-breakpoint
UPDATE "activities" SET "activity" = "activity" || '{"matter": null}'
  WHERE "activity" ->> '_tag' IN ('JobRetried', 'JobDismissed');--> statement-breakpoint
DROP INDEX "activities_ticket";--> statement-breakpoint
DROP INDEX "activities_project";--> statement-breakpoint
DROP INDEX "activities_invoice";--> statement-breakpoint
ALTER TABLE "module_logs" ADD COLUMN "matters" jsonb NOT NULL DEFAULT '[]';--> statement-breakpoint
ALTER TABLE "module_logs" ALTER COLUMN "matters" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "module_logs" ADD COLUMN "names" jsonb GENERATED ALWAYS AS (jsonb_path_query_array(matters, '$[*].id')) STORED;--> statement-breakpoint
ALTER TABLE "activities" ADD COLUMN "names" jsonb GENERATED ALWAYS AS (jsonb_path_query_array(activity, 'strict $.** ? (@.type() == "object").keyvalue() ? (@.key like_regex "(^id|Id)$" && @.value.type() == "string").value')) STORED;--> statement-breakpoint
CREATE INDEX "module_logs_created_at_index" ON "module_logs" ("created_at");--> statement-breakpoint
CREATE INDEX "module_logs_names" ON "module_logs" USING gin ("names");--> statement-breakpoint
CREATE INDEX "activities_names" ON "activities" USING gin ("names");--> statement-breakpoint
CREATE INDEX "activities_searchable" ON "activities" USING gin (folded(jsonb_path_query_array("activity", 'strict $.** ? (@.type() == "string")')::text) gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "email_logs_names" ON "email_logs" USING gin ("names");--> statement-breakpoint
CREATE INDEX "projects_searchable" ON "projects" USING gin (folded(coalesce("title", '')) gin_trgm_ops);

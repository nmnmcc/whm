ALTER TABLE "projects" ADD COLUMN "task_list_id" uuid;--> statement-breakpoint
ALTER TABLE "task_lists" ADD COLUMN "product_id" uuid;--> statement-breakpoint
ALTER TABLE "task_lists" ADD COLUMN "way" text DEFAULT 'Hours' NOT NULL;--> statement-breakpoint
ALTER TABLE "task_lists" ADD COLUMN "assignee_id" uuid;--> statement-breakpoint
ALTER TABLE "task_lists" ADD COLUMN "by_load" boolean DEFAULT false NOT NULL;--> statement-breakpoint
CREATE INDEX "projects_task_list_id_index" ON "projects" ("task_list_id");--> statement-breakpoint
CREATE INDEX "task_lists_product_id_index" ON "task_lists" ("product_id");--> statement-breakpoint
CREATE INDEX "task_lists_assignee_id_index" ON "task_lists" ("assignee_id");--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_task_list_id_task_lists_id_fkey" FOREIGN KEY ("task_list_id") REFERENCES "task_lists"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "task_lists" ADD CONSTRAINT "task_lists_product_id_products_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "task_lists" ADD CONSTRAINT "task_lists_assignee_id_admins_id_fkey" FOREIGN KEY ("assignee_id") REFERENCES "admins"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "task_lists" ADD CONSTRAINT "task_lists_responsible" CHECK (not ("by_load" and "assignee_id" is not null));--> statement-breakpoint
-- Every task says who does it, which is whoever is responsible for the project until somebody is named.
UPDATE "task_lists" SET "tasks" = (
  SELECT jsonb_agg(task || '{"assigneeId": null}'::jsonb ORDER BY place)
  FROM jsonb_array_elements("tasks") WITH ORDINALITY AS each (task, place)
);

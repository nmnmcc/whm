ALTER TABLE "billables" ADD COLUMN "note" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "billables" ADD COLUMN "admin_id" uuid;--> statement-breakpoint
ALTER TABLE "billables" ADD CONSTRAINT "billables_admin_id_admins_id_fkey" FOREIGN KEY ("admin_id") REFERENCES "admins"("id");--> statement-breakpoint
UPDATE "billables" SET "plan" = "plan" || '{"daysToPay": 14, "notify": true}' WHERE "plan" ->> '_tag' IN ('On', 'Every');--> statement-breakpoint
UPDATE "activities" SET "activity" = CASE
    WHEN "known"."is_first" THEN jsonb_build_object('_tag', 'BillableAdded', 'billableId', "known"."billable_id", 'billable', "known"."name")
    ELSE jsonb_build_object('_tag', 'BillableEdited', 'billableId', "known"."billable_id", 'billable', "known"."name", 'cost', null)
  END
  FROM (
    SELECT DISTINCT ON ("entry"."id") "entry"."id", "entry"."activity" ->> 'name' AS "name", "billables"."id" AS "billable_id",
      "billables"."created_at" = "entry"."created_at" AS "is_first"
    FROM "activities" "entry"
    JOIN "billables" ON "billables"."customer_id" = "entry"."customer_id"
      AND "billables"."description" = "entry"."activity" ->> 'name'
      AND "billables"."created_at" <= "entry"."created_at"
    WHERE "entry"."activity" ->> '_tag' = 'RecordSaved' AND "entry"."activity" ->> 'record' = 'billable'
    ORDER BY "entry"."id", "billables"."created_at" DESC
  ) AS "known"
  WHERE "activities"."id" = "known"."id";--> statement-breakpoint
DELETE FROM "activities" WHERE "activity" ->> '_tag' IN ('RecordSaved', 'RecordDeleted') AND "activity" ->> 'record' = 'billable';--> statement-breakpoint
UPDATE "billables" SET "admin_id" = "admins"."id" FROM "activities", "admins"
  WHERE "activities"."activity" ->> '_tag' = 'BillableAdded'
    AND "activities"."activity" ->> 'billableId' = "billables"."id"::text
    AND "admins"."id" = "activities"."actor_id";

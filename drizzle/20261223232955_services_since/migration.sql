ALTER TABLE "services" ADD COLUMN "suspended_on" date;--> statement-breakpoint
ALTER TABLE "upgrades" ADD COLUMN "applied_on" date;--> statement-breakpoint
ALTER TABLE "usage_days" ADD COLUMN "read_at" timestamptz;--> statement-breakpoint
UPDATE "upgrades" SET "applied_on" = "created_at"::date WHERE "applied";--> statement-breakpoint
ALTER TABLE "upgrades" DROP COLUMN "applied";--> statement-breakpoint
-- What a closed meter has counted stays as it is. Only the time is new, and of an earlier day no more than the day is known.
ALTER TABLE "usage_days" DISABLE TRIGGER "counted";--> statement-breakpoint
UPDATE "usage_days" SET "read_at" = "day"::timestamptz;--> statement-breakpoint
ALTER TABLE "usage_days" ENABLE TRIGGER "counted";--> statement-breakpoint
ALTER TABLE "usage_days" ALTER COLUMN "read_at" SET NOT NULL;--> statement-breakpoint
-- The log knows since when a service is suspended, unless that was before there was one.
UPDATE "services" SET "suspended_on" = (
  SELECT max("activities"."created_at")::date FROM "activities"
  WHERE "activities"."customer_id" = "services"."customer_id"
    AND "activities"."activity" ->> '_tag' = 'ServiceActed'
    AND "activities"."activity" ->> 'action' = 'suspend'
    AND "activities"."names" ? "services"."id"::text
) WHERE "status" = 'suspended';

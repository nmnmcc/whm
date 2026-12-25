ALTER TABLE "orders" ADD COLUMN "accepted_at" timestamptz;--> statement-breakpoint
-- The log knows when it was, unless it is older than what the log keeps.
UPDATE "orders" SET "accepted_at" = coalesce(
  (SELECT max("created_at") FROM "activities" WHERE "activity" ->> '_tag' = 'OrderAccepted' AND "names" ? "orders"."id"::text),
  "created_at"
) WHERE "status" = 'active';--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_accepted" CHECK (("status" <> 'pending' or "accepted_at" is null) and ("status" <> 'active' or "accepted_at" is not null));
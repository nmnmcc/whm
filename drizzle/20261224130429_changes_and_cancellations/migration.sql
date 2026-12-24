ALTER TABLE "cancel_requests" ADD COLUMN "asked_by" "actor_kind";--> statement-breakpoint
ALTER TABLE "cancel_requests" ADD COLUMN "withdrawn_on" date;--> statement-breakpoint
ALTER TABLE "upgrades" ADD COLUMN "previous_choices" jsonb;--> statement-breakpoint
ALTER TABLE "upgrades" ADD COLUMN "previous_amount" bigint;--> statement-breakpoint
ALTER TABLE "upgrades" ADD COLUMN "asked_by" "actor_kind";--> statement-breakpoint
-- Only staff give another cause than the wish of the customer.
UPDATE "cancel_requests" SET "asked_by" = CASE WHEN "cause" = 'wish' THEN 'customer' ELSE 'admin' END::"actor_kind";--> statement-breakpoint
-- Nobody has noted what a service cost before its change, so these say that its price has stayed.
UPDATE "upgrades" SET "previous_choices" = "choices", "previous_amount" = "recurring_amount", "asked_by" = CASE WHEN EXISTS (
  SELECT FROM "orders" WHERE "orders"."upgrade_id" = "upgrades"."id" AND "orders"."admin_id" IS NOT NULL
) THEN 'admin' ELSE 'customer' END::"actor_kind";--> statement-breakpoint
ALTER TABLE "cancel_requests" ALTER COLUMN "asked_by" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "upgrades" ALTER COLUMN "previous_choices" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "upgrades" ALTER COLUMN "previous_amount" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "upgrades" ALTER COLUMN "asked_by" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "cancel_requests" ADD CONSTRAINT "cancel_requests_withdrawn" CHECK ("withdrawn_on" is null or "done");

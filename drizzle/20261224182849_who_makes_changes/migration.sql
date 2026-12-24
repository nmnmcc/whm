CREATE TYPE "exchange_by" AS ENUM('customer', 'staff');--> statement-breakpoint
ALTER TABLE "product_addons" ADD COLUMN "at_order" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "product_upgrades" ADD COLUMN "by" "exchange_by" DEFAULT 'customer'::"exchange_by" NOT NULL;--> statement-breakpoint
-- What waits and what was published named the products alone. What nobody could say before is as it was for all of them.
CREATE FUNCTION pg_temp.entries(part text, value jsonb) RETURNS jsonb LANGUAGE sql AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object('id', id) || CASE part
    WHEN 'upgrades' THEN '{"by": "customer"}'::jsonb
    ELSE '{"atOrder": true}'::jsonb
  END ORDER BY id), '[]') FROM jsonb_array_elements_text(value) AS named (id)
$$;--> statement-breakpoint
UPDATE product_drafts SET value = pg_temp.entries(part, value) WHERE part IN ('upgrades', 'addons', 'parents');--> statement-breakpoint
UPDATE product_versions SET value = value || (
  SELECT coalesce(jsonb_object_agg(key, pg_temp.entries(key, kept.value)), '{}')
  FROM jsonb_each(product_versions.value) AS kept
  WHERE key IN ('upgrades', 'addons', 'parents')
);

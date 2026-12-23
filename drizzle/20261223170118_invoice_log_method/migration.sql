-- A charge that failed says what it was for and with what. Of those that are in the log already, only the invoice is known.
UPDATE "activities" SET "activity" = "activity" || jsonb_build_object(
  'method', '',
  'amount', jsonb_build_object(
    'amount', "invoices"."total",
    'currency', jsonb_build_object('code', "currencies"."code", 'decimals', "currencies"."decimals")
  )
)
FROM "invoices"
JOIN "customers" ON "customers"."id" = "invoices"."customer_id"
JOIN "currencies" ON "currencies"."code" = "customers"."currency"
WHERE "activity" ->> '_tag' = 'ChargeFailed' AND "activity" ->> 'invoiceId' = "invoices"."id"::text;
--> statement-breakpoint
DELETE FROM "activities" WHERE "activity" ->> '_tag' = 'ChargeFailed' AND NOT "activity" ? 'amount';

-- The account to pay to is one rule now, and no longer a text of its own beside it.
UPDATE "settings" SET "value" = "value" - 'payTo' WHERE "key" = 'settings';
--> statement-breakpoint
UPDATE "setting_versions" SET "value" = "value" - 'payTo', "rules" = array_remove("rules", 'payTo');
--> statement-breakpoint
DELETE FROM "setting_drafts" WHERE "rule" = 'payTo';
--> statement-breakpoint
-- What a document says cannot change once it is issued. The account that it names only gets the name of the seller, whose it is.
ALTER TABLE "invoices" DISABLE TRIGGER "change";--> statement-breakpoint
UPDATE "invoices" SET "electronic" = jsonb_set("electronic", '{payment}', ("electronic" -> 'payment') - 'bic' || jsonb_build_object(
  'account', CASE WHEN "electronic" #>> '{payment,account}' = '' THEN 'null'::jsonb ELSE jsonb_build_object(
    'id', "electronic" #> '{payment,account}', 'bic', "electronic" #> '{payment,bic}', 'name', "electronic" #> '{seller,name}') END))
WHERE jsonb_typeof("electronic" #> '{payment,account}') = 'string';--> statement-breakpoint
ALTER TABLE "invoices" ENABLE TRIGGER "change";--> statement-breakpoint
ALTER TABLE "corrections" DISABLE TRIGGER "append_only";--> statement-breakpoint
UPDATE "corrections" SET "electronic" = jsonb_set("electronic", '{payment}', ("electronic" -> 'payment') - 'bic' || jsonb_build_object(
  'account', CASE WHEN "electronic" #>> '{payment,account}' = '' THEN 'null'::jsonb ELSE jsonb_build_object(
    'id', "electronic" #> '{payment,account}', 'bic', "electronic" #> '{payment,bic}', 'name', "electronic" #> '{seller,name}') END))
WHERE jsonb_typeof("electronic" #> '{payment,account}') = 'string';--> statement-breakpoint
ALTER TABLE "corrections" ENABLE TRIGGER "append_only";

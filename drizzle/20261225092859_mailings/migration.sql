CREATE TABLE "campaign_exclusions" (
	"campaign_id" uuid,
	"customer_id" uuid,
	CONSTRAINT "campaign_exclusions_pkey" PRIMARY KEY("campaign_id","customer_id")
);
--> statement-breakpoint
ALTER TABLE "campaign_recipients" ADD COLUMN "portion" integer;--> statement-breakpoint
ALTER TABLE "campaigns" ADD COLUMN "admin_id" uuid;--> statement-breakpoint
CREATE INDEX "campaign_exclusions_customer_id_index" ON "campaign_exclusions" ("customer_id");--> statement-breakpoint
ALTER TABLE "campaign_exclusions" ADD CONSTRAINT "campaign_exclusions_campaign_id_campaigns_id_fkey" FOREIGN KEY ("campaign_id") REFERENCES "campaigns"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "campaign_exclusions" ADD CONSTRAINT "campaign_exclusions_customer_id_customers_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "campaigns" ADD CONSTRAINT "campaigns_admin_id_admins_id_fkey" FOREIGN KEY ("admin_id") REFERENCES "admins"("id") ON DELETE SET NULL;--> statement-breakpoint
UPDATE "campaign_recipients" SET "portion" = "together"."number" FROM (
	SELECT "campaign_id", "customer_id", dense_rank() OVER (PARTITION BY "campaign_id" ORDER BY "ordered_at") AS "number"
	FROM "campaign_recipients" WHERE "ordered_at" IS NOT NULL
) AS "together"
WHERE "together"."campaign_id" = "campaign_recipients"."campaign_id" AND "together"."customer_id" = "campaign_recipients"."customer_id";--> statement-breakpoint
ALTER TABLE "campaign_recipients" ADD CONSTRAINT "campaign_recipients_portion" CHECK (("portion" is null) = ("ordered_at" is null));--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON campaign_exclusions
  FOR EACH STATEMENT EXECUTE FUNCTION note_change();

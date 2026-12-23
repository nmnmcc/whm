CREATE TABLE "promotion_groups" (
	"promotion_id" uuid,
	"group_id" uuid,
	CONSTRAINT "promotion_groups_pkey" PRIMARY KEY("promotion_id","group_id")
);
--> statement-breakpoint
ALTER TABLE "promotions" ADD COLUMN "present_customers_only" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "promotion_groups" ADD CONSTRAINT "promotion_groups_promotion_id_promotions_id_fkey" FOREIGN KEY ("promotion_id") REFERENCES "promotions"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "promotion_groups" ADD CONSTRAINT "promotion_groups_group_id_customer_groups_id_fkey" FOREIGN KEY ("group_id") REFERENCES "customer_groups"("id");
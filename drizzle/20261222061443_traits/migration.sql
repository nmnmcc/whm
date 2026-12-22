CREATE TABLE "product_traits" (
	"product_id" uuid,
	"trait_id" uuid,
	"group_id" uuid NOT NULL,
	"value" jsonb NOT NULL,
	CONSTRAINT "product_traits_pkey" PRIMARY KEY("product_id","trait_id")
);
--> statement-breakpoint
CREATE TABLE "recommendations" (
	"group_id" uuid PRIMARY KEY,
	"product_id" uuid NOT NULL,
	"text" jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "traits" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"group_id" uuid NOT NULL,
	"name" jsonb NOT NULL,
	"position" integer NOT NULL,
	CONSTRAINT "traits_id_group_id_unique" UNIQUE("id","group_id")
);
--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_id_group_id_unique" UNIQUE("id","group_id");--> statement-breakpoint
CREATE INDEX "product_traits_trait_id_index" ON "product_traits" ("trait_id");--> statement-breakpoint
CREATE INDEX "traits_group_id_index" ON "traits" ("group_id");--> statement-breakpoint
ALTER TABLE "product_traits" ADD CONSTRAINT "product_traits_product_id_group_id_products_id_group_id_fkey" FOREIGN KEY ("product_id","group_id") REFERENCES "products"("id","group_id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "product_traits" ADD CONSTRAINT "product_traits_trait_id_group_id_traits_id_group_id_fkey" FOREIGN KEY ("trait_id","group_id") REFERENCES "traits"("id","group_id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "recommendations" ADD CONSTRAINT "recommendations_product_id_group_id_products_id_group_id_fkey" FOREIGN KEY ("product_id","group_id") REFERENCES "products"("id","group_id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "traits" ADD CONSTRAINT "traits_group_id_product_groups_id_fkey" FOREIGN KEY ("group_id") REFERENCES "product_groups"("id") ON DELETE CASCADE;
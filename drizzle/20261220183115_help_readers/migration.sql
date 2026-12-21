CREATE TYPE "readers" AS ENUM('everyone', 'customers', 'nobody');--> statement-breakpoint
CREATE TABLE "download_addons" (
	"download_id" uuid,
	"addon_id" uuid,
	CONSTRAINT "download_addons_pkey" PRIMARY KEY("download_id","addon_id")
);
--> statement-breakpoint
CREATE TABLE "download_products" (
	"download_id" uuid,
	"product_id" uuid,
	CONSTRAINT "download_products_pkey" PRIMARY KEY("download_id","product_id")
);
--> statement-breakpoint
CREATE TABLE "downloads" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"category_id" uuid NOT NULL,
	"title" jsonb NOT NULL,
	"body" jsonb NOT NULL,
	"searchable" text NOT NULL,
	"access" text NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"url" text,
	"name" text,
	"size" bigint,
	"stored_as" text UNIQUE,
	"downloads" bigint DEFAULT 0 NOT NULL,
	"updated_at" timestamptz DEFAULT now() NOT NULL,
	CONSTRAINT "downloads_access" CHECK ("access" in ('Everyone', 'Customers', 'Owners', 'Nobody')),
	CONSTRAINT "downloads_place" CHECK (num_nonnulls("url", "stored_as") = 1),
	CONSTRAINT "downloads_file" CHECK (num_nonnulls("name", "size", "stored_as") in (0, 3))
);
--> statement-breakpoint
CREATE TABLE "pictures" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"name" text NOT NULL,
	"type" text NOT NULL,
	"size" bigint NOT NULL,
	"stored_as" text NOT NULL UNIQUE,
	"created_at" timestamptz DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "articles" ADD COLUMN "useless" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "articles" ADD COLUMN "readers" "readers" DEFAULT 'everyone'::"readers" NOT NULL;--> statement-breakpoint
ALTER TABLE "articles" ADD COLUMN "position" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "articles" ADD COLUMN "tags" jsonb DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE "categories" ADD COLUMN "readers" "readers" DEFAULT 'everyone'::"readers" NOT NULL;--> statement-breakpoint
CREATE INDEX "articles_tags_index" ON "articles" USING gin ("tags");--> statement-breakpoint
CREATE INDEX "download_addons_addon_id_index" ON "download_addons" ("addon_id");--> statement-breakpoint
CREATE INDEX "download_products_product_id_index" ON "download_products" ("product_id");--> statement-breakpoint
CREATE INDEX "downloads_category_id_index" ON "downloads" ("category_id");--> statement-breakpoint
ALTER TABLE "download_addons" ADD CONSTRAINT "download_addons_download_id_downloads_id_fkey" FOREIGN KEY ("download_id") REFERENCES "downloads"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "download_addons" ADD CONSTRAINT "download_addons_addon_id_addons_id_fkey" FOREIGN KEY ("addon_id") REFERENCES "addons"("id");--> statement-breakpoint
ALTER TABLE "download_products" ADD CONSTRAINT "download_products_download_id_downloads_id_fkey" FOREIGN KEY ("download_id") REFERENCES "downloads"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "download_products" ADD CONSTRAINT "download_products_product_id_products_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id");--> statement-breakpoint
ALTER TABLE "downloads" ADD CONSTRAINT "downloads_category_id_categories_id_fkey" FOREIGN KEY ("category_id") REFERENCES "categories"("id") ON DELETE CASCADE;
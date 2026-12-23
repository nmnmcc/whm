ALTER TABLE "products" ADD COLUMN "commission" jsonb;--> statement-breakpoint
ALTER TABLE "affiliates" ALTER COLUMN "commission" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "affiliates" ALTER COLUMN "recurring" SET DEFAULT false;--> statement-breakpoint
ALTER TABLE "affiliates" ADD CONSTRAINT "affiliates_agreed" CHECK ("commission" is not null or not "recurring");
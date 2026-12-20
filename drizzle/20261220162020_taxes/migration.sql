ALTER TABLE "invoices" ADD COLUMN "tax_per_line" boolean NOT NULL DEFAULT false;--> statement-breakpoint
ALTER TABLE "invoices" ALTER COLUMN "tax_per_line" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "invoices" ALTER COLUMN "tax1_name" SET DATA TYPE jsonb USING CASE "tax1_name" WHEN '' THEN '{}' ELSE jsonb_build_object("language", "tax1_name") END;--> statement-breakpoint
ALTER TABLE "invoices" ALTER COLUMN "tax2_name" SET DATA TYPE jsonb USING CASE "tax2_name" WHEN '' THEN '{}' ELSE jsonb_build_object("language", "tax2_name") END;

ALTER TABLE "customer_groups" ADD COLUMN "separate_lines" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "customers" ADD COLUMN "separate_lines" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "invoices" ADD COLUMN "groups_lines" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "invoices" ALTER COLUMN "groups_lines" DROP DEFAULT;
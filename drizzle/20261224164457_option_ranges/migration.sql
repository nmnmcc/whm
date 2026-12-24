ALTER TABLE "options" ADD COLUMN "step" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "options" ADD COLUMN "unit" jsonb DEFAULT '{}' NOT NULL;--> statement-breakpoint
ALTER TABLE "options" ADD COLUMN "only_more" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "options" DROP CONSTRAINT "options_quantities", ADD CONSTRAINT "options_quantities" CHECK ("minimum" >= 0 and ("maximum" is null or "maximum" >= "minimum") and "step" >= 1);
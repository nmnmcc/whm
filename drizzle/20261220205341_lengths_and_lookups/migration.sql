ALTER TABLE "tlds" ADD COLUMN "shortest" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "tlds" ADD COLUMN "longest" integer DEFAULT 63 NOT NULL;--> statement-breakpoint
ALTER TABLE "tlds" ADD COLUMN "lookup" jsonb;--> statement-breakpoint
ALTER TABLE "tlds" ADD CONSTRAINT "tlds_lengths" CHECK (1 <= "shortest" and "shortest" <= "longest" and "longest" <= 63);
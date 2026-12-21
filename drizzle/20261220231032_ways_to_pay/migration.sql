ALTER TABLE "pay_methods" ADD COLUMN "ending_told" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "services" ADD COLUMN "gateway" text;
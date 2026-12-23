ALTER TABLE "disputes" ADD COLUMN "told_at" timestamptz DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "failures" ADD COLUMN "moved" text;--> statement-breakpoint
ALTER TABLE "failures" ADD CONSTRAINT "failures_moved_key" UNIQUE("moved");
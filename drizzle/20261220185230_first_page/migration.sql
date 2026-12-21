ALTER TABLE "sessions" ADD COLUMN "seen_at" timestamptz DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "admins" ADD COLUMN "overview" jsonb DEFAULT '[]' NOT NULL;--> statement-breakpoint
CREATE INDEX "sessions_seen_at_index" ON "sessions" ("seen_at");
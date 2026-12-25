ALTER TABLE "users" ADD COLUMN "known_since" timestamptz;--> statement-breakpoint
ALTER TABLE "admins" ADD COLUMN "known_since" timestamptz;
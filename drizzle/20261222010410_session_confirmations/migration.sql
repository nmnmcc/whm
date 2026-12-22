-- Nobody can tell of the sessions from before whether they began with a link, so that everyone signs in again.
DELETE FROM "sessions";--> statement-breakpoint
ALTER TABLE "sessions" ADD COLUMN "confirmed_at" timestamptz;

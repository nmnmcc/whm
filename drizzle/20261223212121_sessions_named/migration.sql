ALTER TABLE "sessions" ADD COLUMN "id" uuid DEFAULT uuidv7() NOT NULL;--> statement-breakpoint
-- Of those who are signed in already nobody knows with what they came, nor of those who signed in before.
ALTER TABLE "sessions" ADD COLUMN "device" jsonb NOT NULL DEFAULT '{"browser": null, "system": null}';--> statement-breakpoint
ALTER TABLE "sessions" ALTER COLUMN "device" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_id_key" UNIQUE("id");--> statement-breakpoint
UPDATE "activities" SET "activity" = "activity" || '{"device": {"browser": null, "system": null}}'
  WHERE "activity" ->> '_tag' IN ('SignedIn', 'SignInFailed');

ALTER TABLE "campaigns" ADD COLUMN "failure_limit" integer;--> statement-breakpoint
ALTER TABLE "campaigns" ADD COLUMN "goes_on_since" timestamptz;--> statement-breakpoint
ALTER TABLE "campaigns" ADD COLUMN "halt" jsonb;--> statement-breakpoint
UPDATE "campaigns" SET "goes_on_since" = now() WHERE "status" = 'sending';--> statement-breakpoint
ALTER TABLE "campaigns" ADD CONSTRAINT "campaigns_halt" CHECK ("halt" is null or "status" in ('draft', 'paused'));--> statement-breakpoint
ALTER TABLE "campaigns" DROP CONSTRAINT "campaigns_times", ADD CONSTRAINT "campaigns_times" CHECK (("starts_at" is null) = ("status" = 'draft') and ("next_at" is null) = ("status" <> 'sending')
        and ("goes_on_since" is null) = ("status" <> 'sending')
        and ("ended_at" is null) = ("status" not in ('sent', 'cancelled')));
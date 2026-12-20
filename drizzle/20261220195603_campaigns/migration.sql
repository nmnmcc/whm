CREATE TYPE "campaign_status" AS ENUM('draft', 'scheduled', 'sending', 'paused', 'sent', 'cancelled');--> statement-breakpoint
ALTER TYPE "daily_task" ADD VALUE 'follow_up' BEFORE 'delete';--> statement-breakpoint
CREATE TABLE "campaign_recipients" (
	"campaign_id" uuid,
	"customer_id" uuid,
	"mail_id" uuid DEFAULT uuidv7() NOT NULL UNIQUE,
	"ordered_at" timestamptz,
	"skipped" boolean DEFAULT false NOT NULL,
	CONSTRAINT "campaign_recipients_pkey" PRIMARY KEY("campaign_id","customer_id")
);
--> statement-breakpoint
CREATE TABLE "campaigns" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"name" text NOT NULL,
	"conditions" jsonb NOT NULL,
	"draft" jsonb NOT NULL,
	"is_marketing" boolean NOT NULL,
	"portion" integer NOT NULL,
	"minutes" integer NOT NULL,
	"status" "campaign_status" DEFAULT 'draft'::"campaign_status" NOT NULL,
	"starts_at" timestamptz,
	"recipients" integer DEFAULT 0 NOT NULL,
	"next_at" timestamptz,
	"ended_at" timestamptz,
	CONSTRAINT "campaigns_times" CHECK (("starts_at" is null) = ("status" = 'draft') and ("next_at" is null) = ("status" <> 'sending')
        and ("ended_at" is null) = ("status" not in ('sent', 'cancelled')))
);
--> statement-breakpoint
CREATE TABLE "follow_up_mails" (
	"follow_up_id" uuid,
	"customer_id" uuid NOT NULL,
	"event" text,
	"mail_id" uuid DEFAULT uuidv7() NOT NULL,
	"sent_at" timestamptz DEFAULT now() NOT NULL,
	CONSTRAINT "follow_up_mails_pkey" PRIMARY KEY("follow_up_id","event")
);
--> statement-breakpoint
CREATE TABLE "follow_ups" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"name" text NOT NULL,
	"enabled" boolean NOT NULL,
	"conditions" jsonb NOT NULL,
	"draft" jsonb NOT NULL,
	"is_marketing" boolean NOT NULL,
	"since" date NOT NULL
);
--> statement-breakpoint
CREATE INDEX "campaign_recipients_waiting" ON "campaign_recipients" ("campaign_id","customer_id") WHERE "ordered_at" is null and not "skipped";--> statement-breakpoint
CREATE INDEX "campaigns_open" ON "campaigns" ("id") WHERE "status" in ('scheduled', 'sending');--> statement-breakpoint
CREATE INDEX "follow_up_mails_customer_id_index" ON "follow_up_mails" ("customer_id");--> statement-breakpoint
ALTER TABLE "campaign_recipients" ADD CONSTRAINT "campaign_recipients_campaign_id_campaigns_id_fkey" FOREIGN KEY ("campaign_id") REFERENCES "campaigns"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "campaign_recipients" ADD CONSTRAINT "campaign_recipients_customer_id_customers_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "follow_up_mails" ADD CONSTRAINT "follow_up_mails_follow_up_id_follow_ups_id_fkey" FOREIGN KEY ("follow_up_id") REFERENCES "follow_ups"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "follow_up_mails" ADD CONSTRAINT "follow_up_mails_customer_id_customers_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE CASCADE;
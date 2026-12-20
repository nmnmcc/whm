CREATE TYPE "repetition" AS ENUM('daily', 'weekly', 'fortnightly', 'monthly', 'quarterly', 'yearly');--> statement-breakpoint
CREATE TABLE "calendar_events" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"title" text NOT NULL,
	"text" text NOT NULL,
	"starts_on" date NOT NULL,
	"ends_on" date NOT NULL,
	"starts_at" text,
	"ends_at" text,
	"repeats" "repetition",
	"until" date,
	CONSTRAINT "calendar_events_end_after_start" CHECK ("ends_on" >= "starts_on" and ("until" is null or "until" >= "starts_on")
        and ("ends_at" is null or ("starts_at" is not null and ("ends_on" > "starts_on" or "ends_at" > "starts_at"))))
);
--> statement-breakpoint
CREATE INDEX "calendar_events_starts_on_index" ON "calendar_events" ("starts_on");--> statement-breakpoint
CREATE INDEX "todos_open" ON "todos" ("due_on") WHERE "status" <> 'done';--> statement-breakpoint
CREATE INDEX "domains_next_due" ON "domains" ("next_due") WHERE "status" in ('active', 'grace');--> statement-breakpoint
CREATE INDEX "service_addons_next_due" ON "service_addons" ("next_due") WHERE "status" in ('active', 'suspended');
CREATE TYPE "change_start" AS ENUM('paid', 'renewal', 'now');--> statement-breakpoint
ALTER TYPE "daily_task" ADD VALUE 'change_plan' BEFORE 'meter';--> statement-breakpoint
ALTER TABLE "upgrades" ADD COLUMN "starts" "change_start" DEFAULT 'paid'::"change_start" NOT NULL;--> statement-breakpoint
ALTER TABLE "upgrades" ADD COLUMN "starts_on" date;--> statement-breakpoint
ALTER TABLE "upgrades" ADD COLUMN "withdrawn_on" date;--> statement-breakpoint
CREATE UNIQUE INDEX "upgrades_planned" ON "upgrades" ("service_id") WHERE "starts" = 'renewal' and "applied_on" is null and "withdrawn_on" is null;--> statement-breakpoint
ALTER TABLE "upgrades" ADD CONSTRAINT "upgrades_starts_on" CHECK (("starts" = 'renewal') = ("starts_on" is not null));--> statement-breakpoint
ALTER TABLE "upgrades" ADD CONSTRAINT "upgrades_withdrawn" CHECK ("withdrawn_on" is null or ("starts" = 'renewal' and "applied_on" is null));
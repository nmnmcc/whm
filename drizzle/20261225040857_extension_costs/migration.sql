CREATE TYPE "cost_kind" AS ENUM('register', 'transfer', 'renew', 'redemption');--> statement-breakpoint
ALTER TYPE "daily_task" ADD VALUE 'costs' BEFORE 'reprice';--> statement-breakpoint
CREATE TABLE "cost_changes" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"registrar" text NOT NULL,
	"tld" text NOT NULL,
	"kind" "cost_kind" NOT NULL,
	"before" jsonb,
	"after" jsonb,
	"changed_at" timestamptz NOT NULL
);
--> statement-breakpoint
CREATE TABLE "cost_readings" (
	"registrar" text PRIMARY KEY,
	"read_at" timestamptz NOT NULL
);
--> statement-breakpoint
CREATE TABLE "registrar_costs" (
	"registrar" text,
	"tld" text,
	"costs" jsonb NOT NULL,
	CONSTRAINT "registrar_costs_pkey" PRIMARY KEY("registrar","tld")
);
--> statement-breakpoint
ALTER TABLE "tlds" ADD COLUMN "is_on_sale" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "tlds" ADD COLUMN "cost" bigint;--> statement-breakpoint
ALTER TABLE "tlds" ADD COLUMN "rule" jsonb;--> statement-breakpoint
CREATE INDEX "cost_changes_registrar_tld_index" ON "cost_changes" ("registrar","tld");--> statement-breakpoint
ALTER TABLE "cost_changes" ADD CONSTRAINT "cost_changes_registrar_registrars_name_fkey" FOREIGN KEY ("registrar") REFERENCES "registrars"("name");--> statement-breakpoint
ALTER TABLE "cost_readings" ADD CONSTRAINT "cost_readings_registrar_registrars_name_fkey" FOREIGN KEY ("registrar") REFERENCES "registrars"("name");--> statement-breakpoint
ALTER TABLE "registrar_costs" ADD CONSTRAINT "registrar_costs_registrar_registrars_name_fkey" FOREIGN KEY ("registrar") REFERENCES "registrars"("name");--> statement-breakpoint
ALTER TABLE "tlds" ADD CONSTRAINT "tlds_cost" CHECK ("cost" >= 0);
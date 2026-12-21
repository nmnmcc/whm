CREATE TABLE "premium_names" (
	"name" text PRIMARY KEY,
	"costs" jsonb NOT NULL,
	"found_at" timestamptz DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "domains" ADD COLUMN "premium" jsonb;--> statement-breakpoint
CREATE INDEX "premium_names_found_at_index" ON "premium_names" ("found_at");--> statement-breakpoint
ALTER TABLE "domains" ADD CONSTRAINT "domains_premium_yearly" CHECK ("premium" is null or "years" = 1);
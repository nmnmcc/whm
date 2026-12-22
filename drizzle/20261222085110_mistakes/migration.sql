CREATE TABLE "mistakes" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"trace" text NOT NULL UNIQUE,
	"method" text NOT NULL,
	"path" text NOT NULL,
	"created_at" timestamptz DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "mistakes_created_at_index" ON "mistakes" ("created_at");--> statement-breakpoint
CREATE INDEX "mistakes_searchable" ON "mistakes" USING gin (folded(coalesce("trace", '')) gin_trgm_ops);
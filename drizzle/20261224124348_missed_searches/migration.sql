CREATE TABLE "missed_searches" (
	"day" date,
	"language" text,
	"search" text,
	"times" integer DEFAULT 1 NOT NULL,
	"last_at" timestamptz NOT NULL,
	CONSTRAINT "missed_searches_pkey" PRIMARY KEY("day","language","search")
);
--> statement-breakpoint
DROP INDEX "articles_tags_index";--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON "missed_searches" FOR EACH STATEMENT EXECUTE FUNCTION note_change();

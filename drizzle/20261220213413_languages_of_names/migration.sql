ALTER TABLE "domains" ADD COLUMN "language" text;--> statement-breakpoint
ALTER TABLE "domains" ADD CONSTRAINT "domains_language" CHECK ("language" is null or "name" ~ '(^|[.])xn--');
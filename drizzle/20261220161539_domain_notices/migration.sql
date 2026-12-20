CREATE TABLE "domain_notices" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"domain_id" uuid NOT NULL,
	"mail_id" uuid NOT NULL,
	"message" text NOT NULL,
	"expires_on" date NOT NULL,
	"days" integer NOT NULL,
	"created_at" timestamptz DEFAULT now() NOT NULL,
	CONSTRAINT "domain_notices_once" UNIQUE("domain_id","expires_on","days")
);
--> statement-breakpoint
CREATE INDEX "domain_notices_created_at_index" ON "domain_notices" ("created_at");--> statement-breakpoint
ALTER TABLE "domain_notices" ADD CONSTRAINT "domain_notices_domain_id_domains_id_fkey" FOREIGN KEY ("domain_id") REFERENCES "domains"("id");
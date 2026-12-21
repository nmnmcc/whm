CREATE TYPE "provider_kind" AS ENUM('google', 'microsoft', 'github', 'oidc');--> statement-breakpoint
CREATE TABLE "identities" (
	"provider_id" uuid,
	"issuer" text,
	"subject" text,
	"user_id" uuid NOT NULL,
	"email" text,
	"created_at" timestamptz DEFAULT now() NOT NULL,
	"last_used_at" timestamptz,
	CONSTRAINT "identities_taken" PRIMARY KEY("provider_id","issuer","subject"),
	CONSTRAINT "identities_one_each" UNIQUE("provider_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "identity_providers" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"kind" "provider_kind" NOT NULL,
	"name" text NOT NULL,
	"slug" text NOT NULL CONSTRAINT "identity_providers_slug_taken" UNIQUE,
	"issuer" text,
	"client_id" text NOT NULL,
	"secret" bytea NOT NULL,
	"enabled" boolean NOT NULL,
	CONSTRAINT "identity_providers_issuer" CHECK ("kind" <> 'oidc' or "issuer" is not null)
);
--> statement-breakpoint
CREATE INDEX "identities_user_id_index" ON "identities" ("user_id");--> statement-breakpoint
ALTER TABLE "identities" ADD CONSTRAINT "identities_provider_id_identity_providers_id_fkey" FOREIGN KEY ("provider_id") REFERENCES "identity_providers"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "identities" ADD CONSTRAINT "identities_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;
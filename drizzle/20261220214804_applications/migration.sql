CREATE TABLE "access_tokens" (
	"digest" bytea PRIMARY KEY,
	"application_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"scopes" jsonb NOT NULL,
	"expires_at" timestamptz NOT NULL
);
--> statement-breakpoint
CREATE TABLE "applications" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"name" text NOT NULL,
	"address" text NOT NULL,
	"return_addresses" jsonb NOT NULL,
	"digest" bytea NOT NULL,
	"created_at" timestamptz DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "authorization_codes" (
	"digest" bytea PRIMARY KEY,
	"application_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"scopes" jsonb NOT NULL,
	"return_address" text NOT NULL,
	"nonce" text,
	"challenge" text,
	"expires_at" timestamptz NOT NULL
);
--> statement-breakpoint
CREATE TABLE "consents" (
	"application_id" uuid,
	"user_id" uuid,
	"scopes" jsonb NOT NULL,
	"created_at" timestamptz DEFAULT now() NOT NULL,
	"last_used_at" timestamptz,
	CONSTRAINT "consents_pkey" PRIMARY KEY("application_id","user_id")
);
--> statement-breakpoint
CREATE INDEX "access_tokens_expires_at_index" ON "access_tokens" ("expires_at");--> statement-breakpoint
CREATE INDEX "authorization_codes_expires_at_index" ON "authorization_codes" ("expires_at");--> statement-breakpoint
CREATE INDEX "consents_user_id_index" ON "consents" ("user_id");--> statement-breakpoint
ALTER TABLE "access_tokens" ADD CONSTRAINT "access_tokens_consent" FOREIGN KEY ("application_id","user_id") REFERENCES "consents"("application_id","user_id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "authorization_codes" ADD CONSTRAINT "authorization_codes_consent" FOREIGN KEY ("application_id","user_id") REFERENCES "consents"("application_id","user_id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "consents" ADD CONSTRAINT "consents_application_id_applications_id_fkey" FOREIGN KEY ("application_id") REFERENCES "applications"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "consents" ADD CONSTRAINT "consents_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;
ALTER TYPE "token_purpose" ADD VALUE 'passkey';--> statement-breakpoint
CREATE TABLE "passkeys" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"admin_id" uuid,
	"user_id" uuid,
	"name" text NOT NULL,
	"credential" bytea NOT NULL CONSTRAINT "passkeys_credential_taken" UNIQUE,
	"public_key" bytea NOT NULL,
	"algorithm" integer NOT NULL,
	"counter" bigint NOT NULL,
	"created_at" timestamptz DEFAULT now() NOT NULL,
	"last_used_at" timestamptz,
	CONSTRAINT "passkeys_subject" CHECK (num_nonnulls("admin_id", "user_id") = 1)
);
--> statement-breakpoint
CREATE TABLE "recovery_codes" (
	"digest" bytea PRIMARY KEY,
	"admin_id" uuid,
	"user_id" uuid,
	CONSTRAINT "recovery_codes_subject" CHECK (num_nonnulls("admin_id", "user_id") = 1)
);
--> statement-breakpoint
CREATE INDEX "passkeys_admin_id_index" ON "passkeys" ("admin_id");--> statement-breakpoint
CREATE INDEX "passkeys_user_id_index" ON "passkeys" ("user_id");--> statement-breakpoint
CREATE INDEX "recovery_codes_admin_id_index" ON "recovery_codes" ("admin_id");--> statement-breakpoint
CREATE INDEX "recovery_codes_user_id_index" ON "recovery_codes" ("user_id");--> statement-breakpoint
ALTER TABLE "passkeys" ADD CONSTRAINT "passkeys_admin_id_admins_id_fkey" FOREIGN KEY ("admin_id") REFERENCES "admins"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "passkeys" ADD CONSTRAINT "passkeys_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "recovery_codes" ADD CONSTRAINT "recovery_codes_admin_id_admins_id_fkey" FOREIGN KEY ("admin_id") REFERENCES "admins"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "recovery_codes" ADD CONSTRAINT "recovery_codes_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;
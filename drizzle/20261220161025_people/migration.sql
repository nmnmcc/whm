ALTER TYPE "token_purpose" ADD VALUE 'invite' BEFORE 'totp';--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"email" text NOT NULL CONSTRAINT "users_email_taken" UNIQUE,
	"name" text NOT NULL,
	"language" text NOT NULL,
	"password_hash" text,
	"totp_secret" bytea,
	"verified_at" timestamptz,
	"last_login_at" timestamptz,
	"last_login_ip" text DEFAULT '' NOT NULL,
	"created_at" timestamptz DEFAULT now() NOT NULL,
	CONSTRAINT "users_email_lower" CHECK ("email" = lower("email"))
);
--> statement-breakpoint
ALTER TABLE "activities" DROP CONSTRAINT "activities_contact_id_contacts_id_fkey";--> statement-breakpoint
ALTER TABLE "sessions" DROP CONSTRAINT "sessions_contact_id_contacts_id_fkey";--> statement-breakpoint
ALTER TABLE "tokens" DROP CONSTRAINT "tokens_customer_id_customers_id_fkey";--> statement-breakpoint
DROP TABLE "logins";--> statement-breakpoint
ALTER TABLE "customers" DROP CONSTRAINT "customers_email_taken";--> statement-breakpoint
DROP INDEX "contacts_customer_id_index";--> statement-breakpoint
DROP INDEX "sessions_contact_id_index";--> statement-breakpoint
ALTER TABLE "activities" ADD COLUMN "user_id" uuid;--> statement-breakpoint
ALTER TABLE "contacts" ADD COLUMN "user_id" uuid;--> statement-breakpoint
ALTER TABLE "customers" ADD COLUMN "owner_id" uuid DEFAULT uuidv7() NOT NULL;--> statement-breakpoint
ALTER TABLE "customers" ALTER COLUMN "owner_id" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "sessions" ADD COLUMN "user_id" uuid;--> statement-breakpoint
ALTER TABLE "tokens" ADD COLUMN "user_id" uuid;--> statement-breakpoint
-- Everyone becomes a person of their own. Contacts without a password are still to be invited.
INSERT INTO "users" ("id", "email", "name", "language", "password_hash", "totp_secret", "verified_at", "last_login_at", "created_at")
SELECT "owner_id", "email", "name", "language", "password_hash", "totp_secret", "verified_at", "last_login_at", "created_at" FROM "customers";--> statement-breakpoint
UPDATE "contacts" SET "user_id" = uuidv7() WHERE "password_hash" IS NOT NULL;--> statement-breakpoint
INSERT INTO "users" ("id", "email", "name", "language", "password_hash", "totp_secret", "last_login_at", "created_at")
SELECT "user_id", "email", "name", "language", "password_hash", "totp_secret", "last_login_at", "created_at" FROM "contacts" WHERE "user_id" IS NOT NULL;--> statement-breakpoint
UPDATE "activities" SET "actor_id" = coalesce((SELECT "user_id" FROM "contacts" WHERE "contacts"."id" = "activities"."contact_id"), "customers"."owner_id")
FROM "customers" WHERE "activities"."actor" = 'customer' AND "customers"."id" = "activities"."actor_id";--> statement-breakpoint
ALTER TABLE "activities" DROP COLUMN "contact_id";--> statement-breakpoint
ALTER TABLE "contacts" DROP COLUMN "password_hash";--> statement-breakpoint
ALTER TABLE "contacts" DROP COLUMN "totp_secret";--> statement-breakpoint
ALTER TABLE "customers" DROP COLUMN "password_hash";--> statement-breakpoint
ALTER TABLE "customers" DROP COLUMN "totp_secret";--> statement-breakpoint
ALTER TABLE "customers" DROP COLUMN "verified_at";--> statement-breakpoint
ALTER TABLE "sessions" DROP COLUMN "contact_id";--> statement-breakpoint
ALTER TABLE "tokens" DROP COLUMN "customer_id";--> statement-breakpoint
ALTER TABLE "contacts" ADD CONSTRAINT "contacts_user_once" UNIQUE("customer_id","user_id");--> statement-breakpoint
ALTER TABLE "contacts" DROP CONSTRAINT "contacts_email_taken";--> statement-breakpoint
ALTER TABLE "contacts" ADD CONSTRAINT "contacts_email_taken" UNIQUE("customer_id","email");--> statement-breakpoint
CREATE INDEX "activities_user_id_id_index" ON "activities" ("user_id","id");--> statement-breakpoint
CREATE INDEX "contacts_user_id_index" ON "contacts" ("user_id");--> statement-breakpoint
CREATE INDEX "contacts_email_index" ON "contacts" ("email");--> statement-breakpoint
CREATE INDEX "customers_owner_id_index" ON "customers" ("owner_id");--> statement-breakpoint
CREATE INDEX "customers_email_index" ON "customers" ("email");--> statement-breakpoint
CREATE INDEX "sessions_user_id_index" ON "sessions" ("user_id");--> statement-breakpoint
CREATE INDEX "tokens_contact_id_index" ON "tokens" ("contact_id");--> statement-breakpoint
ALTER TABLE "activities" ADD CONSTRAINT "activities_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "contacts" ADD CONSTRAINT "contacts_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id");--> statement-breakpoint
ALTER TABLE "customers" ADD CONSTRAINT "customers_owner_id_users_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id");--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "tokens" ADD CONSTRAINT "tokens_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "contacts" ADD CONSTRAINT "contacts_sign_in" CHECK ("can_sign_in" or "user_id" is null);--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_subject" CHECK (num_nonnulls("admin_id", "user_id") = 1);--> statement-breakpoint
ALTER TABLE "tokens" ADD CONSTRAINT "tokens_subject" CHECK (num_nonnulls("admin_id", "user_id", "contact_id") = 1);
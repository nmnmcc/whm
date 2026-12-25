CREATE TABLE "invitations" (
	"contact_id" uuid PRIMARY KEY,
	"digest" bytea NOT NULL UNIQUE,
	"inviter_id" uuid,
	"sent_at" timestamptz NOT NULL,
	"expires_at" timestamptz NOT NULL,
	"wanted_at" timestamptz
);
--> statement-breakpoint
INSERT INTO invitations (contact_id, digest, sent_at, expires_at)
  SELECT contact_id, digest, expires_at - interval '7 days', expires_at FROM tokens WHERE purpose = 'invite';--> statement-breakpoint
DELETE FROM tokens WHERE purpose = 'invite';--> statement-breakpoint
ALTER TABLE "tokens" DROP CONSTRAINT "tokens_contact_id_contacts_id_fkey";--> statement-breakpoint
DROP INDEX "tokens_contact_id_index";--> statement-breakpoint
ALTER TABLE "tokens" DROP CONSTRAINT "tokens_email";--> statement-breakpoint
ALTER TABLE "tokens" ALTER COLUMN "purpose" SET DATA TYPE text;--> statement-breakpoint
DROP TYPE "token_purpose";--> statement-breakpoint
CREATE TYPE "token_purpose" AS ENUM('reset', 'verify', 'enter', 'totp', 'passkey', 'keep', 'restore', 'recovery_codes', 'phone');--> statement-breakpoint
ALTER TABLE "tokens" ALTER COLUMN "purpose" SET DATA TYPE "token_purpose" USING "purpose"::"token_purpose";--> statement-breakpoint
ALTER TABLE "tokens" ADD CONSTRAINT "tokens_email" CHECK (("email" is not null) = ("purpose"::text in ('reset', 'restore', 'verify')));--> statement-breakpoint
ALTER TABLE "tokens" DROP COLUMN "contact_id";--> statement-breakpoint
ALTER TABLE "invitations" ADD CONSTRAINT "invitations_contact_id_contacts_id_fkey" FOREIGN KEY ("contact_id") REFERENCES "contacts"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "invitations" ADD CONSTRAINT "invitations_inviter_id_users_id_fkey" FOREIGN KEY ("inviter_id") REFERENCES "users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "tokens" ADD CONSTRAINT "tokens_subject" CHECK (num_nonnulls("admin_id", "user_id") = 1);--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON invitations FOR EACH STATEMENT EXECUTE FUNCTION note_change();

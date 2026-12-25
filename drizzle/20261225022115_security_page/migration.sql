CREATE TYPE "sign_in_way" AS ENUM('password', 'passkey', 'service', 'mail', 'link', 'totp', 'recovery_code', 'let_in');--> statement-breakpoint
ALTER TYPE "token_purpose" ADD VALUE 'recovery_codes';--> statement-breakpoint
-- Of those from before nobody knows it, until they are used the next time.
ALTER TABLE "passkeys" ADD COLUMN "is_verified" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "passkeys" ALTER COLUMN "is_verified" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "sign_ins" ADD COLUMN "shown" "sign_in_way";--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "password_since" timestamptz;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "mail_codes" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "sign_in_notices" jsonb DEFAULT '["new_browser","change","wrong_tries"]' NOT NULL;--> statement-breakpoint
ALTER TABLE "admins" ADD COLUMN "password_since" timestamptz;--> statement-breakpoint
ALTER TABLE "admins" ADD COLUMN "sign_in_notices" jsonb DEFAULT '["new_browser","change","wrong_tries"]' NOT NULL;--> statement-breakpoint
DELETE FROM "sign_ins" WHERE "stage" = 'second_step';--> statement-breakpoint
ALTER TABLE "sign_ins" ADD CONSTRAINT "sign_ins_shown" CHECK (("stage"::text = 'second_step') = ("shown" is not null));--> statement-breakpoint
UPDATE "users" SET "password_since" = coalesce(
  (SELECT max("created_at") FROM "activities"
    WHERE "actor_id" = "users"."id" AND "activity" ->> '_tag' = 'PasswordChanged'),
  "users"."created_at"
) WHERE "password_hash" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_password" CHECK (("password_hash" is null) = ("password_since" is null));--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_mail_codes" CHECK ("mail_codes" or "verified_at" is not null);--> statement-breakpoint
UPDATE "admins" SET "password_since" = coalesce(
  (SELECT max("created_at") FROM "activities"
    WHERE "actor_id" = "admins"."id" AND "activity" ->> '_tag' = 'PasswordChanged'),
  "admins"."created_at"
) WHERE "password_hash" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "admins" ADD CONSTRAINT "admins_password" CHECK (("password_hash" is null) = ("password_since" is null));--> statement-breakpoint
UPDATE "activities" SET "activity" = "activity" || '{"ways": []}' WHERE "activity" ->> '_tag' = 'SignedIn';--> statement-breakpoint
UPDATE "activities" SET "activity" = "activity" || '{"guessed": "password"}' WHERE "activity" ->> '_tag' = 'SignInFailed';--> statement-breakpoint
-- Someone can always manage the staff, with a password or with a passkey that is enough alone.
CREATE OR REPLACE FUNCTION keep_full_admin() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    PERFORM pg_advisory_xact_lock('admins'::regclass::oid::bigint);
    IF NOT EXISTS (
        SELECT FROM admins a JOIN roles r ON r.id = a.role_id
        WHERE NOT a.disabled AND r.permissions ? 'all'
            AND (a.password_hash IS NOT NULL OR EXISTS (SELECT FROM passkeys p WHERE p.admin_id = a.id AND p.is_verified))
    ) THEN
        PERFORM violates('admins_full_access', 'at least one administrator must keep full access');
    END IF;
    RETURN NULL;
END $$;--> statement-breakpoint
CREATE CONSTRAINT TRIGGER full_access AFTER DELETE OR UPDATE OF is_verified ON passkeys DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW WHEN (OLD.admin_id IS NOT NULL AND OLD.is_verified) EXECUTE FUNCTION keep_full_admin();

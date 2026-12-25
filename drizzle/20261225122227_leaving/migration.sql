ALTER TABLE "sessions" ADD COLUMN "looks_as_id" uuid;--> statement-breakpoint
ALTER TABLE "admins" ADD COLUMN "leaves_at" timestamptz;--> statement-breakpoint
ALTER TABLE "admins" ADD COLUMN "departure" jsonb;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_looks_as_id_roles_id_fkey" FOREIGN KEY ("looks_as_id") REFERENCES "roles"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_look_of_staff" CHECK ("looks_as_id" is null or "admin_id" is not null);--> statement-breakpoint
ALTER TABLE "admins" ADD CONSTRAINT "admins_leaves_once" CHECK (("leaves_at" is null) = ("departure" is null));--> statement-breakpoint
ALTER TABLE "admins" ADD CONSTRAINT "admins_stays_out" CHECK ("leaves_at" is null or not "disabled");--> statement-breakpoint
-- Someone can always manage the staff, with a password or with a passkey that is enough alone. Whoever is to leave does not count.
CREATE OR REPLACE FUNCTION keep_full_admin() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    PERFORM pg_advisory_xact_lock('admins'::regclass::oid::bigint);
    IF NOT EXISTS (
        SELECT FROM admins a JOIN roles r ON r.id = a.role_id
        WHERE NOT a.disabled AND a.leaves_at IS NULL AND r.permissions ? 'all'
            AND (a.password_hash IS NOT NULL OR EXISTS (SELECT FROM passkeys p WHERE p.admin_id = a.id AND p.is_verified))
    ) THEN
        PERFORM violates('admins_full_access', 'at least one administrator must keep full access');
    END IF;
    RETURN NULL;
END $$;--> statement-breakpoint
-- What an administrator sees changes with the role as which they look.
DROP TRIGGER note_change ON sessions;--> statement-breakpoint
CREATE TRIGGER note_change AFTER DELETE OR UPDATE OF admin_id, user_id, customer_id, looks_as_id OR TRUNCATE ON sessions
    FOR EACH STATEMENT EXECUTE FUNCTION note_change();

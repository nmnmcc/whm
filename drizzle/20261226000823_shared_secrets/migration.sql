CREATE TABLE "application_days" (
	"application_id" uuid,
	"day" date,
	"end" text,
	"count" integer NOT NULL,
	"last_at" timestamptz NOT NULL,
	CONSTRAINT "application_days_pkey" PRIMARY KEY("application_id","day","end")
);
--> statement-breakpoint
CREATE TABLE "shared_secrets" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"application_id" uuid,
	"hook_id" uuid,
	"kept" bytea NOT NULL,
	"admin_id" uuid,
	"created_at" timestamptz DEFAULT now() NOT NULL,
	"last_used_at" timestamptz,
	"ends_at" timestamptz,
	CONSTRAINT "shared_secrets_one_owner" CHECK (num_nonnulls("application_id", "hook_id") = 1)
);
--> statement-breakpoint
INSERT INTO "shared_secrets" ("application_id", "kept", "created_at") SELECT "id", "digest", "created_at" FROM "applications";--> statement-breakpoint
INSERT INTO "shared_secrets" ("hook_id", "kept") SELECT "id", "secret" FROM "hooks";--> statement-breakpoint
-- One that was to work until somebody forgot it has a week left.
INSERT INTO "shared_secrets" ("hook_id", "kept", "ends_at")
	SELECT "id", "former_secret", now() + interval '7 days' FROM "hooks" WHERE "former_secret" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "applications" DROP COLUMN "digest";--> statement-breakpoint
ALTER TABLE "hooks" DROP COLUMN "secret";--> statement-breakpoint
ALTER TABLE "hooks" DROP COLUMN "former_secret";--> statement-breakpoint
CREATE UNIQUE INDEX "shared_secrets_one_of_application" ON "shared_secrets" ("application_id") WHERE "ends_at" is null;--> statement-breakpoint
CREATE UNIQUE INDEX "shared_secrets_one_of_hook" ON "shared_secrets" ("hook_id") WHERE "ends_at" is null;--> statement-breakpoint
CREATE INDEX "shared_secrets_application_id_index" ON "shared_secrets" ("application_id");--> statement-breakpoint
CREATE INDEX "shared_secrets_hook_id_index" ON "shared_secrets" ("hook_id");--> statement-breakpoint
CREATE INDEX "shared_secrets_admin_id_index" ON "shared_secrets" ("admin_id");--> statement-breakpoint
ALTER TABLE "application_days" ADD CONSTRAINT "application_days_application_id_applications_id_fkey" FOREIGN KEY ("application_id") REFERENCES "applications"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "shared_secrets" ADD CONSTRAINT "shared_secrets_application_id_applications_id_fkey" FOREIGN KEY ("application_id") REFERENCES "applications"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "shared_secrets" ADD CONSTRAINT "shared_secrets_hook_id_hooks_id_fkey" FOREIGN KEY ("hook_id") REFERENCES "hooks"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "shared_secrets" ADD CONSTRAINT "shared_secrets_admin_id_admins_id_fkey" FOREIGN KEY ("admin_id") REFERENCES "admins"("id") ON DELETE SET NULL;--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON shared_secrets
	FOR EACH STATEMENT EXECUTE FUNCTION note_change();

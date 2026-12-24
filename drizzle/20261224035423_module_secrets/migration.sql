DELETE FROM "connection_tests";--> statement-breakpoint
CREATE TABLE "former_settings" (
	"account" text PRIMARY KEY,
	"sealed" bytea NOT NULL,
	"until" timestamptz NOT NULL
);
--> statement-breakpoint
CREATE TABLE "module_secrets" (
	"account" text,
	"setting" text,
	"changed_at" timestamptz NOT NULL,
	"admin_id" uuid,
	CONSTRAINT "module_secrets_pkey" PRIMARY KEY("account","setting")
);
--> statement-breakpoint
ALTER TABLE "connection_tests" ADD COLUMN "took" integer NOT NULL;--> statement-breakpoint
ALTER TABLE "module_logs" ADD COLUMN "took" integer;--> statement-breakpoint
ALTER TABLE "former_settings" ADD CONSTRAINT "former_settings_account_settings_key_fkey" FOREIGN KEY ("account") REFERENCES "settings"("key") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "module_secrets" ADD CONSTRAINT "module_secrets_account_settings_key_fkey" FOREIGN KEY ("account") REFERENCES "settings"("key") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "module_secrets" ADD CONSTRAINT "module_secrets_admin_id_admins_id_fkey" FOREIGN KEY ("admin_id") REFERENCES "admins"("id") ON DELETE SET NULL;--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON former_settings FOR EACH STATEMENT EXECUTE FUNCTION note_change();--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON module_secrets FOR EACH STATEMENT EXECUTE FUNCTION note_change();

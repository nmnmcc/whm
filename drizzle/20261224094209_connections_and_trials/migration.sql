ALTER TYPE "daily_task" ADD VALUE 'test' BEFORE 'follow_up';--> statement-breakpoint
CREATE TABLE "connection_tests" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"connection" text NOT NULL,
	"trouble" text,
	"took" integer NOT NULL,
	"created_at" timestamptz NOT NULL
);
--> statement-breakpoint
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
CREATE TABLE "product_trials" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"product_id" uuid NOT NULL,
	"server_id" uuid NOT NULL,
	"admin_id" uuid,
	"module_settings" jsonb NOT NULL,
	"options" jsonb NOT NULL,
	"domain" text NOT NULL,
	"username" text NOT NULL,
	"password" bytea,
	"module_data" jsonb DEFAULT '{}' NOT NULL,
	"steps" jsonb DEFAULT '[]' NOT NULL,
	"started_at" timestamptz NOT NULL,
	"result" text,
	"ends_at" timestamptz,
	"gone_at" timestamptz
);
--> statement-breakpoint
CREATE INDEX "connection_tests_created_at_index" ON "connection_tests" ("created_at");--> statement-breakpoint
CREATE INDEX "module_logs_module_id_index" ON "module_logs" ("module","id");--> statement-breakpoint
CREATE INDEX "product_trials_product_id_started_at_index" ON "product_trials" ("product_id","started_at");--> statement-breakpoint
CREATE INDEX "product_trials_server_id_index" ON "product_trials" ("server_id");--> statement-breakpoint
CREATE INDEX "product_trials_admin_id_index" ON "product_trials" ("admin_id");--> statement-breakpoint
CREATE INDEX "product_trials_ends_at_index" ON "product_trials" ("ends_at") WHERE "ends_at" is not null;--> statement-breakpoint
ALTER TABLE "former_settings" ADD CONSTRAINT "former_settings_account_settings_key_fkey" FOREIGN KEY ("account") REFERENCES "settings"("key") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "module_secrets" ADD CONSTRAINT "module_secrets_account_settings_key_fkey" FOREIGN KEY ("account") REFERENCES "settings"("key") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "module_secrets" ADD CONSTRAINT "module_secrets_admin_id_admins_id_fkey" FOREIGN KEY ("admin_id") REFERENCES "admins"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "product_trials" ADD CONSTRAINT "product_trials_product_id_products_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id");--> statement-breakpoint
ALTER TABLE "product_trials" ADD CONSTRAINT "product_trials_server_id_servers_id_fkey" FOREIGN KEY ("server_id") REFERENCES "servers"("id");--> statement-breakpoint
ALTER TABLE "product_trials" ADD CONSTRAINT "product_trials_admin_id_admins_id_fkey" FOREIGN KEY ("admin_id") REFERENCES "admins"("id") ON DELETE SET NULL;--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON connection_tests FOR EACH STATEMENT EXECUTE FUNCTION note_change();--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON former_settings FOR EACH STATEMENT EXECUTE FUNCTION note_change();--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON module_secrets FOR EACH STATEMENT EXECUTE FUNCTION note_change();--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON product_trials FOR EACH STATEMENT EXECUTE FUNCTION note_change();
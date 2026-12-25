CREATE TABLE "dispatch_admins" (
	"dispatch_id" uuid,
	"admin_id" uuid,
	CONSTRAINT "dispatch_admins_pkey" PRIMARY KEY("dispatch_id","admin_id")
);
--> statement-breakpoint
CREATE TABLE "dispatch_exports" (
	"dispatch_id" uuid,
	"export_id" uuid,
	CONSTRAINT "dispatch_exports_pkey" PRIMARY KEY("dispatch_id","export_id")
);
--> statement-breakpoint
CREATE TABLE "dispatches" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"reports" jsonb NOT NULL,
	"rhythm" jsonb NOT NULL,
	"hour" integer NOT NULL,
	"period" text NOT NULL,
	"with_files" boolean NOT NULL,
	"addresses" jsonb NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"settled_at" timestamptz NOT NULL,
	"sent_at" timestamptz
);
--> statement-breakpoint
CREATE INDEX "dispatch_admins_admin_id_index" ON "dispatch_admins" ("admin_id");--> statement-breakpoint
CREATE INDEX "dispatch_exports_export_id_index" ON "dispatch_exports" ("export_id");--> statement-breakpoint
ALTER TABLE "dispatch_admins" ADD CONSTRAINT "dispatch_admins_dispatch_id_dispatches_id_fkey" FOREIGN KEY ("dispatch_id") REFERENCES "dispatches"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "dispatch_admins" ADD CONSTRAINT "dispatch_admins_admin_id_admins_id_fkey" FOREIGN KEY ("admin_id") REFERENCES "admins"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "dispatch_exports" ADD CONSTRAINT "dispatch_exports_dispatch_id_dispatches_id_fkey" FOREIGN KEY ("dispatch_id") REFERENCES "dispatches"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "dispatch_exports" ADD CONSTRAINT "dispatch_exports_export_id_exports_id_fkey" FOREIGN KEY ("export_id") REFERENCES "exports"("id");--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON "dispatches"
  FOR EACH STATEMENT EXECUTE FUNCTION note_change();--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON "dispatch_exports"
  FOR EACH STATEMENT EXECUTE FUNCTION note_change();--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON "dispatch_admins"
  FOR EACH STATEMENT EXECUTE FUNCTION note_change();

CREATE TABLE "saved_views" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"name" text NOT NULL,
	"admin_id" uuid,
	"role_id" uuid,
	"conditions" jsonb NOT NULL,
	CONSTRAINT "saved_views_reader" CHECK (num_nonnulls("admin_id", "role_id") < 2)
);
--> statement-breakpoint
CREATE TABLE "view_watches" (
	"view_id" uuid,
	"admin_id" uuid,
	"seen" uuid[] DEFAULT '{}'::uuid[] NOT NULL,
	"looked_at" timestamptz,
	CONSTRAINT "view_watches_pkey" PRIMARY KEY("view_id","admin_id")
);
--> statement-breakpoint
DROP TABLE "ticket_views";--> statement-breakpoint
CREATE INDEX "saved_views_admin_id_index" ON "saved_views" ("admin_id");--> statement-breakpoint
CREATE INDEX "saved_views_role_id_index" ON "saved_views" ("role_id");--> statement-breakpoint
CREATE INDEX "view_watches_admin_id_index" ON "view_watches" ("admin_id");--> statement-breakpoint
ALTER TABLE "saved_views" ADD CONSTRAINT "saved_views_admin_id_admins_id_fkey" FOREIGN KEY ("admin_id") REFERENCES "admins"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "saved_views" ADD CONSTRAINT "saved_views_role_id_roles_id_fkey" FOREIGN KEY ("role_id") REFERENCES "roles"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "view_watches" ADD CONSTRAINT "view_watches_view_id_saved_views_id_fkey" FOREIGN KEY ("view_id") REFERENCES "saved_views"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "view_watches" ADD CONSTRAINT "view_watches_admin_id_admins_id_fkey" FOREIGN KEY ("admin_id") REFERENCES "admins"("id") ON DELETE CASCADE;--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON "saved_views"
  FOR EACH STATEMENT EXECUTE FUNCTION note_change();--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON "view_watches"
  FOR EACH STATEMENT EXECUTE FUNCTION note_change();

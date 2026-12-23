CREATE TABLE "ticket_views" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"name" text NOT NULL,
	"admin_id" uuid,
	"role_id" uuid,
	"conditions" jsonb NOT NULL,
	CONSTRAINT "ticket_views_reader" CHECK (num_nonnulls("admin_id", "role_id") < 2)
);
--> statement-breakpoint
CREATE INDEX "ticket_views_admin_id_index" ON "ticket_views" ("admin_id");--> statement-breakpoint
CREATE INDEX "ticket_views_role_id_index" ON "ticket_views" ("role_id");--> statement-breakpoint
ALTER TABLE "ticket_views" ADD CONSTRAINT "ticket_views_admin_id_admins_id_fkey" FOREIGN KEY ("admin_id") REFERENCES "admins"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "ticket_views" ADD CONSTRAINT "ticket_views_role_id_roles_id_fkey" FOREIGN KEY ("role_id") REFERENCES "roles"("id") ON DELETE CASCADE;--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON ticket_views
  FOR EACH STATEMENT EXECUTE FUNCTION note_change();

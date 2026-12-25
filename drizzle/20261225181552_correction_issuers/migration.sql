ALTER TABLE "corrections" ADD COLUMN "admin_id" uuid;--> statement-breakpoint
CREATE INDEX "corrections_admin_id_index" ON "corrections" ("admin_id");--> statement-breakpoint
ALTER TABLE "corrections" ADD CONSTRAINT "corrections_admin_id_admins_id_fkey" FOREIGN KEY ("admin_id") REFERENCES "admins"("id");
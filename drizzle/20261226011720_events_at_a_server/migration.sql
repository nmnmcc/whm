ALTER TABLE "calendar_events" ADD COLUMN "server_id" uuid;--> statement-breakpoint
CREATE INDEX "calendar_events_server_id_index" ON "calendar_events" ("server_id");--> statement-breakpoint
ALTER TABLE "calendar_events" ADD CONSTRAINT "calendar_events_server_id_servers_id_fkey" FOREIGN KEY ("server_id") REFERENCES "servers"("id") ON DELETE SET NULL;
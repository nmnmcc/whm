CREATE TYPE "filling" AS ENUM('emptiest', 'inTurn');--> statement-breakpoint
CREATE TABLE "server_groups" (
	"name" text PRIMARY KEY,
	"filling" "filling" NOT NULL,
	"latest_server_id" uuid,
	CONSTRAINT "server_groups_name" CHECK ("name" <> '')
);
--> statement-breakpoint
ALTER TABLE "server_groups" ADD CONSTRAINT "server_groups_latest_server_id_servers_id_fkey" FOREIGN KEY ("latest_server_id") REFERENCES "servers"("id") ON DELETE SET NULL;
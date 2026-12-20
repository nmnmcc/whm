CREATE TYPE "server_check" AS ENUM('web', 'mail', 'ftp');--> statement-breakpoint
CREATE TABLE "server_checks" (
	"server_id" uuid,
	"check" "server_check",
	"is_answering" boolean,
	"since" timestamptz,
	CONSTRAINT "server_checks_pkey" PRIMARY KEY("server_id","check"),
	CONSTRAINT "server_checks_since" CHECK (("is_answering" is null) = ("since" is null))
);
--> statement-breakpoint
CREATE TABLE "server_vitals" (
	"server_id" uuid PRIMARY KEY,
	"load" double precision NOT NULL,
	"started_at" timestamptz NOT NULL,
	CONSTRAINT "server_vitals_load" CHECK ("load" >= 0)
);
--> statement-breakpoint
ALTER TABLE "servers" ADD COLUMN "public_name" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "servers" ADD COLUMN "status_url" text;--> statement-breakpoint
ALTER TABLE "announcements" ADD COLUMN "updated_at" timestamptz DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "network_issues" ADD COLUMN "updated_at" timestamptz DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "server_checks" ADD CONSTRAINT "server_checks_server_id_servers_id_fkey" FOREIGN KEY ("server_id") REFERENCES "servers"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "server_vitals" ADD CONSTRAINT "server_vitals_server_id_servers_id_fkey" FOREIGN KEY ("server_id") REFERENCES "servers"("id") ON DELETE CASCADE;
CREATE TABLE "server_soundings" (
	"server_id" uuid,
	"check" "server_check",
	"slot" integer,
	"answered" integer NOT NULL,
	"missed" integer NOT NULL,
	"at" timestamptz NOT NULL,
	"took" integer NOT NULL,
	CONSTRAINT "server_soundings_pkey" PRIMARY KEY("server_id","check","slot")
);
--> statement-breakpoint
CREATE TABLE "attempts" (
	"job_id" text PRIMARY KEY,
	"names" jsonb NOT NULL,
	"made" jsonb NOT NULL
);
--> statement-breakpoint
ALTER TABLE "failures" ADD COLUMN "took" integer;--> statement-breakpoint
ALTER TABLE "failures" ADD COLUMN "earlier" jsonb DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE "server_soundings" ADD CONSTRAINT "server_soundings_server_id_servers_id_fkey" FOREIGN KEY ("server_id") REFERENCES "servers"("id") ON DELETE CASCADE;
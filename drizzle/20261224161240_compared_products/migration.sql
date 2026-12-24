CREATE TABLE "server_packages" (
	"server_id" uuid,
	"name" text,
	"limits" jsonb NOT NULL,
	CONSTRAINT "server_packages_pkey" PRIMARY KEY("server_id","name")
);
--> statement-breakpoint
DROP TABLE "recommendations";--> statement-breakpoint
ALTER TABLE "traits" ADD COLUMN "measure" text;--> statement-breakpoint
ALTER TABLE "server_packages" ADD CONSTRAINT "server_packages_server_id_servers_id_fkey" FOREIGN KEY ("server_id") REFERENCES "servers"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "traits" ADD CONSTRAINT "traits_named" CHECK ("measure" is not null or "name" <> '{}');--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON "server_packages"
FOR EACH STATEMENT EXECUTE FUNCTION note_change();

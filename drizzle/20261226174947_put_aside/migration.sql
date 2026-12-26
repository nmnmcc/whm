CREATE TABLE "put_aside" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"server_id" uuid,
	"registrar" text,
	"name" text NOT NULL,
	CONSTRAINT "put_aside_once" UNIQUE NULLS NOT DISTINCT("server_id","registrar","name"),
	CONSTRAINT "put_aside_somewhere" CHECK (num_nonnulls("server_id", "registrar") = 1)
);
--> statement-breakpoint
CREATE INDEX "put_aside_registrar_index" ON "put_aside" ("registrar");--> statement-breakpoint
ALTER TABLE "put_aside" ADD CONSTRAINT "put_aside_server_id_servers_id_fkey" FOREIGN KEY ("server_id") REFERENCES "servers"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "put_aside" ADD CONSTRAINT "put_aside_registrar_registrars_name_fkey" FOREIGN KEY ("registrar") REFERENCES "registrars"("name") ON DELETE CASCADE;--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON "put_aside" FOR EACH STATEMENT EXECUTE FUNCTION note_change();
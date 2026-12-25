ALTER TABLE "departments" DROP CONSTRAINT "departments_email_lower";--> statement-breakpoint
DROP INDEX "departments_email_taken";--> statement-breakpoint
CREATE TABLE "department_addresses" (
	"address" text,
	"department_id" uuid NOT NULL,
	CONSTRAINT "departments_email_taken" PRIMARY KEY("address"),
	CONSTRAINT "department_addresses_department_id_address_unique" UNIQUE("department_id","address"),
	CONSTRAINT "departments_email_lower" CHECK ("address" = lower("address"))
);
--> statement-breakpoint
ALTER TABLE "departments" ADD COLUMN "closes_after" integer;--> statement-breakpoint
ALTER TABLE "department_addresses" ADD CONSTRAINT "department_addresses_department_id_departments_id_fkey" FOREIGN KEY ("department_id") REFERENCES "departments"("id");--> statement-breakpoint
INSERT INTO "department_addresses" ("address", "department_id") SELECT "email", "id" FROM "departments" WHERE "email" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "departments" ADD CONSTRAINT "departments_answers_from" FOREIGN KEY ("id","email") REFERENCES "department_addresses"("department_id","address");--> statement-breakpoint
ALTER TABLE "fields" DROP CONSTRAINT "fields_department_id_departments_id_fkey", ADD CONSTRAINT "fields_department_id_departments_id_fkey" FOREIGN KEY ("department_id") REFERENCES "departments"("id");--> statement-breakpoint
ALTER TABLE "departments" ADD CONSTRAINT "departments_closes_after" CHECK ("closes_after" > 0);--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON department_addresses FOR EACH STATEMENT EXECUTE FUNCTION note_change();

CREATE TYPE "merged_record_kind" AS ENUM('own', 'moved', 'made', 'aside', 'changed', 'between');--> statement-breakpoint
ALTER TYPE "daily_task" ADD VALUE 'merge' BEFORE 'meter';--> statement-breakpoint
CREATE TABLE "merger_records" (
	"merger_id" uuid,
	"holder" text,
	"key" jsonb,
	"kind" "merged_record_kind",
	"row" jsonb,
	CONSTRAINT "merger_records_pkey" PRIMARY KEY("merger_id","kind","holder","key"),
	CONSTRAINT "merger_records_row" CHECK (("kind" in ('aside', 'changed')) = ("row" is not null))
);
--> statement-breakpoint
CREATE TABLE "mergers" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"customer_id" uuid NOT NULL CONSTRAINT "mergers_customer_once" UNIQUE,
	"former_id" uuid NOT NULL CONSTRAINT "mergers_former_once" UNIQUE,
	"owner_id" uuid NOT NULL,
	"former" jsonb NOT NULL,
	"until" date NOT NULL
);
--> statement-breakpoint
CREATE INDEX "mergers_owner_id_index" ON "mergers" ("owner_id");--> statement-breakpoint
ALTER TABLE "merger_records" ADD CONSTRAINT "merger_records_merger_id_mergers_id_fkey" FOREIGN KEY ("merger_id") REFERENCES "mergers"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "mergers" ADD CONSTRAINT "mergers_customer_id_customers_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id");--> statement-breakpoint
ALTER TABLE "mergers" ADD CONSTRAINT "mergers_owner_id_users_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id");--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON mergers FOR EACH STATEMENT EXECUTE FUNCTION note_change();
--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON merger_records FOR EACH STATEMENT EXECUTE FUNCTION note_change();

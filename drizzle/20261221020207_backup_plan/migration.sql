CREATE TABLE "backup_plan" (
	"id" boolean PRIMARY KEY DEFAULT true,
	"store_id" uuid,
	"sftp" jsonb,
	"keep_days" integer NOT NULL,
	"private_key" bytea,
	"public_key" text,
	CONSTRAINT "backup_plan_one" CHECK ("id"),
	CONSTRAINT "backup_plan_one_target" CHECK ("store_id" IS NULL OR "sftp" IS NULL),
	CONSTRAINT "backup_plan_key" CHECK (("private_key" IS NULL) = ("public_key" IS NULL))
);
--> statement-breakpoint
ALTER TABLE "backup_plan" ADD CONSTRAINT "backup_plan_store_id_stores_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id");
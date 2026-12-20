CREATE TYPE "delivery_status" AS ENUM('waiting', 'delivered', 'failed');--> statement-breakpoint
CREATE TABLE "deliveries" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"hook_id" uuid NOT NULL,
	"event" jsonb NOT NULL,
	"status" "delivery_status" DEFAULT 'waiting'::"delivery_status" NOT NULL,
	"attempts" jsonb DEFAULT '[]' NOT NULL,
	"created_at" timestamptz DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "hooks" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"name" text NOT NULL CONSTRAINT "hooks_name_taken" UNIQUE,
	"enabled" boolean NOT NULL,
	"events" jsonb NOT NULL,
	"conditions" jsonb NOT NULL,
	"with_contact" boolean NOT NULL,
	"language" text NOT NULL,
	"destination" bytea NOT NULL,
	"secret" bytea NOT NULL,
	"former_secret" bytea,
	"failing_since" timestamptz,
	CONSTRAINT "hooks_events" CHECK (jsonb_array_length("events") > 0)
);
--> statement-breakpoint
CREATE INDEX "deliveries_hook_id_id_index" ON "deliveries" ("hook_id","id");--> statement-breakpoint
CREATE INDEX "deliveries_created_at_index" ON "deliveries" ("created_at");--> statement-breakpoint
ALTER TABLE "deliveries" ADD CONSTRAINT "deliveries_hook_id_hooks_id_fkey" FOREIGN KEY ("hook_id") REFERENCES "hooks"("id") ON DELETE CASCADE;
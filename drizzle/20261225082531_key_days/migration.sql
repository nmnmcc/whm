CREATE TABLE "key_days" (
	"key_id" uuid,
	"day" date,
	"calls" integer NOT NULL,
	"refused" integer NOT NULL,
	"took" bigint NOT NULL,
	"last_at" timestamptz NOT NULL,
	"last_from" text NOT NULL,
	"last_status" integer NOT NULL,
	CONSTRAINT "key_days_pkey" PRIMARY KEY("key_id","day"),
	CONSTRAINT "key_days_refused" CHECK ("refused" between 0 and "calls")
);
--> statement-breakpoint
-- Only the digest is known of the keys that are there, so they have no ending.
ALTER TABLE "api_keys" ADD COLUMN "ending" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "api_keys" ALTER COLUMN "ending" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "api_keys" ADD COLUMN "successor_id" uuid;--> statement-breakpoint
ALTER TABLE "api_keys" ADD COLUMN "is_end_told" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "api_keys" DROP COLUMN "last_used_at";--> statement-breakpoint
ALTER TABLE "api_keys" ADD CONSTRAINT "api_keys_successor_id_api_keys_id_fkey" FOREIGN KEY ("successor_id") REFERENCES "api_keys"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "key_days" ADD CONSTRAINT "key_days_key_id_api_keys_id_fkey" FOREIGN KEY ("key_id") REFERENCES "api_keys"("id") ON DELETE CASCADE;
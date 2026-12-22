ALTER TABLE "contacts" ALTER COLUMN "name" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "contacts" ALTER COLUMN "permissions" DROP NOT NULL;--> statement-breakpoint
UPDATE "contacts" SET "permissions" = NULL, "user_id" = NULL WHERE NOT "can_sign_in" OR "permissions" = '[]';--> statement-breakpoint
SET CONSTRAINTS ALL IMMEDIATE;--> statement-breakpoint
ALTER TABLE "contacts" DROP COLUMN "can_sign_in";--> statement-breakpoint
ALTER TABLE "contacts" ADD CONSTRAINT "contacts_permissions" CHECK (jsonb_array_length("permissions") > 0);--> statement-breakpoint
ALTER TABLE "contacts" ADD CONSTRAINT "contacts_name" CHECK ("name" is not null or ("permissions" is not null and "user_id" is null and "address" is null));--> statement-breakpoint
ALTER TABLE "contacts" ADD CONSTRAINT "contacts_sign_in" CHECK ("permissions" is not null or "user_id" is null);
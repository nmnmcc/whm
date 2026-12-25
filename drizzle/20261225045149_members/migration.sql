ALTER TABLE "contacts" DROP CONSTRAINT "contacts_permissions";--> statement-breakpoint
ALTER TABLE "contacts" ADD COLUMN "rights" jsonb;--> statement-breakpoint
ALTER TABLE "contacts" ADD COLUMN "joined_at" timestamptz;--> statement-breakpoint
-- Whoever could answer in projects could read them as well.
UPDATE "contacts" SET "rights" = jsonb_build_object(
  'permissions', CASE
    WHEN "permissions" ? 'projects.change' THEN ("permissions" - 'projects.change' - 'projects') || '["projects"]'
    ELSE "permissions"
  END,
  'website', null, 'until', null, 'needsSecondStep', false
) WHERE "permissions" IS NOT NULL;--> statement-breakpoint
UPDATE "contacts" SET "joined_at" = "created_at" WHERE "user_id" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "contacts" DROP COLUMN "permissions";--> statement-breakpoint
ALTER TABLE "contacts" ADD CONSTRAINT "contacts_joined" CHECK (("user_id" is null) = ("joined_at" is null));--> statement-breakpoint
ALTER TABLE "contacts" ADD CONSTRAINT "contacts_sign_in" CHECK ("rights" is not null or "user_id" is null);--> statement-breakpoint
ALTER TABLE "contacts" ADD CONSTRAINT "contacts_name" CHECK ("name" is not null or ("rights" is not null and "user_id" is null and "address" is null));
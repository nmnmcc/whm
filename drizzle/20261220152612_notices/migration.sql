-- Everybody goes on being told of everything that their role lets them see.
ALTER TABLE "admins" ADD COLUMN "notices" jsonb NOT NULL DEFAULT '["tickets", "orders", "failures"]';--> statement-breakpoint
ALTER TABLE "admins" ALTER COLUMN "notices" DROP DEFAULT;

ALTER TABLE "servers" ADD COLUMN "fingerprint" text;--> statement-breakpoint
ALTER TABLE "servers" ADD COLUMN "monthly_cost" bigint;--> statement-breakpoint
ALTER TABLE "usage_days" ALTER COLUMN "disk_megabytes" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "servers" ADD CONSTRAINT "servers_fingerprint" CHECK (not "verified" or "fingerprint" is null);--> statement-breakpoint
ALTER TABLE "servers" ADD CONSTRAINT "servers_monthly_cost" CHECK ("monthly_cost" >= 0);--> statement-breakpoint
ALTER TABLE "servers" DROP CONSTRAINT "servers_username", ADD CONSTRAINT "servers_username" CHECK ("username" <> '' or "module" in ('hetzner', 'interworx', 'plesk', 'pterodactyl', 'solusvm2'));
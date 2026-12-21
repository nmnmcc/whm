ALTER TABLE "servers" ADD COLUMN "monthly_cost" bigint;--> statement-breakpoint
ALTER TABLE "servers" ADD CONSTRAINT "servers_monthly_cost" CHECK ("monthly_cost" >= 0);
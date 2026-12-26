ALTER TYPE "queue_kind" ADD VALUE 'Permission' BEFORE 'Todo';--> statement-breakpoint
ALTER TABLE "admins" ADD COLUMN "request" jsonb;
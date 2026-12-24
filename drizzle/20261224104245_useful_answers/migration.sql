ALTER TABLE "ticket_replies" DROP CONSTRAINT "ticket_replies_rating";--> statement-breakpoint
ALTER TABLE "ticket_replies" ADD COLUMN "is_useful" boolean;--> statement-breakpoint
ALTER TABLE "ticket_replies" DROP COLUMN "rating";--> statement-breakpoint
ALTER TABLE "ticket_replies" ADD CONSTRAINT "ticket_replies_useful" CHECK ("is_useful" is null or "author" = 'staff');
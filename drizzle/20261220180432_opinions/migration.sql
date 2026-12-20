CREATE TYPE "closers" AS ENUM('requester', 'staff');--> statement-breakpoint
CREATE TABLE "ticket_opinions" (
	"ticket_id" uuid PRIMARY KEY,
	"comment" text NOT NULL,
	"created_at" timestamptz NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ticket_scores" (
	"ticket_id" uuid,
	"admin_id" uuid,
	"score" integer NOT NULL,
	CONSTRAINT "ticket_scores_pkey" PRIMARY KEY("ticket_id","admin_id"),
	CONSTRAINT "ticket_scores_score" CHECK ("score" between 1 and 5)
);
--> statement-breakpoint
ALTER TABLE "departments" ADD COLUMN "confirms" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "departments" ADD COLUMN "closed_by" "closers" DEFAULT 'requester'::"closers" NOT NULL;--> statement-breakpoint
ALTER TABLE "departments" ADD COLUMN "asks_opinion" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "tickets" ADD COLUMN "closed_by" "closers";--> statement-breakpoint
ALTER TABLE "tickets" ADD COLUMN "asked_opinion" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "ticket_opinions" ADD CONSTRAINT "ticket_opinions_ticket_id_tickets_id_fkey" FOREIGN KEY ("ticket_id") REFERENCES "tickets"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "ticket_scores" ADD CONSTRAINT "ticket_scores_ticket_id_ticket_opinions_ticket_id_fkey" FOREIGN KEY ("ticket_id") REFERENCES "ticket_opinions"("ticket_id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "ticket_scores" ADD CONSTRAINT "ticket_scores_admin_id_admins_id_fkey" FOREIGN KEY ("admin_id") REFERENCES "admins"("id") ON DELETE CASCADE;
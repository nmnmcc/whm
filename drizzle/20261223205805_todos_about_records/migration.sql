ALTER TABLE "todos" DROP CONSTRAINT "todos_domain_id_domains_id_fkey";--> statement-breakpoint
ALTER TABLE "todos" ADD COLUMN "about" jsonb;--> statement-breakpoint
UPDATE "todos" SET "about" = jsonb_build_object('_tag', 'Domain', 'id', "domain_id") WHERE "domain_id" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "todos" ADD COLUMN "steps" jsonb DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE "todos" DROP COLUMN "domain_id";--> statement-breakpoint
CREATE INDEX "todos_about" ON "todos" (("about" ->> 'id'));--> statement-breakpoint
CREATE UNIQUE INDEX "todos_one_open" ON "todos" (("about" ->> 'id'),"work") WHERE "status" <> 'done';--> statement-breakpoint
ALTER TABLE "todos" ADD CONSTRAINT "todos_work_of_domain" CHECK ("work" is null or coalesce("about" ->> '_tag', '') = 'Domain');

ALTER TABLE "orders" ADD COLUMN "admin_id" uuid;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "user_id" uuid;--> statement-breakpoint
ALTER TABLE "transactions" ADD COLUMN "card_country" text;--> statement-breakpoint
ALTER TABLE "orders" ALTER COLUMN "ip" SET DATA TYPE inet USING "ip"::inet;--> statement-breakpoint
ALTER TABLE "orders" ALTER COLUMN "ip" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "orders" ALTER COLUMN "ip" DROP NOT NULL;--> statement-breakpoint
CREATE INDEX "orders_admin_id_index" ON "orders" ("admin_id");--> statement-breakpoint
CREATE INDEX "orders_user_id_index" ON "orders" ("user_id");--> statement-breakpoint
CREATE INDEX "orders_network" ON "orders" USING gist ("ip" inet_ops);--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_admin_id_admins_id_fkey" FOREIGN KEY ("admin_id") REFERENCES "admins"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_placer" CHECK ("admin_id" is null or ("user_id" is null and "ip" is null));
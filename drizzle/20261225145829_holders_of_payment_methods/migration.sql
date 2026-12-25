ALTER TABLE "pay_methods" ADD COLUMN "user_id" uuid;--> statement-breakpoint
CREATE INDEX "pay_methods_user_id_index" ON "pay_methods" ("user_id");--> statement-breakpoint
ALTER TABLE "pay_methods" ADD CONSTRAINT "pay_methods_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL;
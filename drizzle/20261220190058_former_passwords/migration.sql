CREATE TABLE "former_passwords" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"admin_id" uuid,
	"user_id" uuid,
	"password_hash" text NOT NULL,
	"replaced_at" timestamptz DEFAULT now() NOT NULL,
	CONSTRAINT "former_passwords_subject" CHECK (num_nonnulls("admin_id", "user_id") = 1)
);
--> statement-breakpoint
CREATE INDEX "former_passwords_admin_id_replaced_at_index" ON "former_passwords" ("admin_id","replaced_at");--> statement-breakpoint
CREATE INDEX "former_passwords_user_id_replaced_at_index" ON "former_passwords" ("user_id","replaced_at");--> statement-breakpoint
ALTER TABLE "former_passwords" ADD CONSTRAINT "former_passwords_admin_id_admins_id_fkey" FOREIGN KEY ("admin_id") REFERENCES "admins"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "former_passwords" ADD CONSTRAINT "former_passwords_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;
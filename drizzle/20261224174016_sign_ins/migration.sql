CREATE TYPE "sign_in_stage" AS ENUM('code', 'second_step', 'new_password');--> statement-breakpoint
CREATE TABLE "sign_ins" (
	"digest" bytea PRIMARY KEY,
	"stage" "sign_in_stage" NOT NULL,
	"admin_id" uuid,
	"user_id" uuid,
	"email" text,
	"is_for_password" boolean DEFAULT false NOT NULL,
	"code_digest" bytea,
	"tries_left" integer,
	"sent_at" timestamptz,
	"expires_at" timestamptz NOT NULL,
	CONSTRAINT "sign_ins_stage" CHECK (case when "stage" = 'code'
        then num_nonnulls("email", "code_digest", "tries_left", "sent_at") = 4 and num_nonnulls("admin_id", "user_id") = 0
        else num_nonnulls("email", "code_digest", "tries_left", "sent_at") = 0 and num_nonnulls("admin_id", "user_id") = 1 end),
	CONSTRAINT "sign_ins_tries" CHECK ("tries_left" >= 0)
);
--> statement-breakpoint
CREATE TABLE "wrong_passwords" (
	"subject" bytea PRIMARY KEY,
	"tries" integer NOT NULL,
	"until" timestamptz NOT NULL
);
--> statement-breakpoint
CREATE INDEX "sign_ins_expires_at_index" ON "sign_ins" ("expires_at");--> statement-breakpoint
CREATE INDEX "sign_ins_admin_id_index" ON "sign_ins" ("admin_id");--> statement-breakpoint
CREATE INDEX "sign_ins_user_id_index" ON "sign_ins" ("user_id");--> statement-breakpoint
ALTER TABLE "sign_ins" ADD CONSTRAINT "sign_ins_admin_id_admins_id_fkey" FOREIGN KEY ("admin_id") REFERENCES "admins"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "sign_ins" ADD CONSTRAINT "sign_ins_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;
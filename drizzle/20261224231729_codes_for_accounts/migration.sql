-- Whoever is about to sign in begins again.
DELETE FROM "sign_ins";--> statement-breakpoint
ALTER TYPE "sign_in_stage" ADD VALUE 'new_account';--> statement-breakpoint
ALTER TABLE "sign_ins" DROP COLUMN "is_for_password";--> statement-breakpoint
CREATE TYPE "code_purpose" AS ENUM('sign_in', 'password', 'account');--> statement-breakpoint
ALTER TABLE "sign_ins" ADD COLUMN "purpose" "code_purpose";--> statement-breakpoint
ALTER TABLE "sign_ins" ADD COLUMN "new_user_id" uuid;--> statement-breakpoint
ALTER TABLE "sign_ins" DROP CONSTRAINT "sign_ins_stage", ADD CONSTRAINT "sign_ins_stage" CHECK (case "stage"::text
        when 'code' then num_nonnulls("email", "purpose", "code_digest", "tries_left", "sent_at") = 5
          and num_nonnulls("admin_id", "new_user_id") = 0
        when 'new_account' then num_nonnulls("email", "new_user_id") = 2
          and num_nonnulls("admin_id", "user_id", "purpose", "code_digest", "tries_left", "sent_at") = 0
        else num_nonnulls("admin_id", "user_id") = 1
          and num_nonnulls("new_user_id", "purpose", "code_digest", "tries_left", "sent_at") = 0 end);
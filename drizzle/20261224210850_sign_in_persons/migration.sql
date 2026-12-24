DROP TABLE "wrong_passwords";--> statement-breakpoint
ALTER TABLE "sign_ins" DROP CONSTRAINT "sign_ins_stage", ADD CONSTRAINT "sign_ins_stage" CHECK (case when "stage" = 'code'
        then num_nonnulls("email", "code_digest", "tries_left", "sent_at") = 4 and "admin_id" is null
        else num_nonnulls("code_digest", "tries_left", "sent_at") = 0 and num_nonnulls("admin_id", "user_id") = 1 end);--> statement-breakpoint
ALTER TABLE "tokens" DROP CONSTRAINT "tokens_email";--> statement-breakpoint
-- Links that are on their way went to the address that somebody has now.
UPDATE "tokens" SET "email" = coalesce((SELECT "email" FROM "users" WHERE "id" = "user_id"), (SELECT "email" FROM "admins" WHERE "id" = "admin_id")) WHERE "purpose" = 'reset';--> statement-breakpoint
ALTER TABLE "tokens" ADD CONSTRAINT "tokens_email" CHECK (("email" is not null) = ("purpose"::text in ('reset', 'restore', 'verify')));

ALTER TYPE "token_purpose" ADD VALUE 'keep';--> statement-breakpoint
CREATE TABLE "let_ins" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"sign_in" bytea NOT NULL UNIQUE,
	"number" integer NOT NULL,
	"numbers" jsonb NOT NULL,
	"is_let_in" boolean DEFAULT false NOT NULL,
	"ip" text NOT NULL,
	"device" jsonb NOT NULL,
	"created_at" timestamptz NOT NULL,
	"expires_at" timestamptz NOT NULL,
	CONSTRAINT "let_ins_number" CHECK ("numbers" @> to_jsonb("number"))
);
--> statement-breakpoint
ALTER TABLE "sessions" ADD COLUMN "is_by_link" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "second_steps_end_at" timestamptz;--> statement-breakpoint
ALTER TABLE "let_ins" ADD CONSTRAINT "let_ins_sign_in_sign_ins_digest_fkey" FOREIGN KEY ("sign_in") REFERENCES "sign_ins"("digest") ON DELETE CASCADE;
CREATE TABLE "signing_keys" (
	"kid" text PRIMARY KEY,
	"public_key" jsonb NOT NULL,
	"sealed" bytea NOT NULL,
	"created_at" timestamptz NOT NULL
);

CREATE TABLE "mail_domains" (
	"domain" text PRIMARY KEY,
	"attempts" integer DEFAULT 0 NOT NULL,
	"last_attempt_at" timestamptz
);

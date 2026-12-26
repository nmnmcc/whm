CREATE TABLE "website_days" (
	"website" text,
	"day" date,
	"hits" integer NOT NULL,
	"last_at" timestamptz NOT NULL,
	CONSTRAINT "website_days_pkey" PRIMARY KEY("website","day")
);

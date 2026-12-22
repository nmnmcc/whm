CREATE TABLE "versions" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"version" text NOT NULL,
	"commit" text,
	"backup" text,
	"at" timestamptz DEFAULT now() NOT NULL
);

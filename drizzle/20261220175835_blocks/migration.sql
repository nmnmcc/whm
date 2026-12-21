CREATE TABLE "blocks" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"network" cidr NOT NULL CONSTRAINT "blocks_network_taken" UNIQUE,
	"reason" text NOT NULL,
	"is_automatic" boolean NOT NULL,
	"until" timestamptz,
	"created_at" timestamptz DEFAULT now() NOT NULL
);

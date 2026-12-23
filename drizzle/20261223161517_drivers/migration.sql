CREATE TABLE "access_points" (
	"name" text PRIMARY KEY,
	"plugin" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "gateways" (
	"name" text PRIMARY KEY,
	"plugin" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "panels" (
	"name" text PRIMARY KEY,
	"plugin" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "registrars" (
	"name" text PRIMARY KEY,
	"plugin" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "servers" DROP CONSTRAINT "servers_username";
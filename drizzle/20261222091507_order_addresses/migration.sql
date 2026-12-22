-- The address of an order becomes one that the database can compare. Whoever has none that is one has none.
ALTER TABLE "orders" ALTER COLUMN "ip" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "orders" ALTER COLUMN "ip" DROP NOT NULL;--> statement-breakpoint
UPDATE "orders" SET "ip" = NULL WHERE NOT pg_input_is_valid("ip", 'inet');

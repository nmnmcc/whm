CREATE TYPE "counter" AS ENUM('invoice', 'proforma', 'credit_note', 'debit_note', 'ticket');--> statement-breakpoint
ALTER TABLE "counters" RENAME COLUMN "document" TO "name";--> statement-breakpoint
ALTER TABLE "counters" ALTER COLUMN "name" SET DATA TYPE "counter" USING "name"::text::"counter";
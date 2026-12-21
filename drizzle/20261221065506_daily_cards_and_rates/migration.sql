ALTER TYPE "daily_task" ADD VALUE 'exchange_rates' BEFORE 'reprice';--> statement-breakpoint
ALTER TYPE "daily_task" ADD VALUE 'warn_card' BEFORE 'remind';--> statement-breakpoint
ALTER TYPE "daily_task" ADD VALUE 'forget_card' BEFORE 'remind';
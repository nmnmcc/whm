ALTER TABLE "products" DROP CONSTRAINT "products_welcome_template_id_welcome_templates_id_fkey";--> statement-breakpoint
DROP TABLE "email_templates";--> statement-breakpoint
DROP TABLE "welcome_templates";--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_welcome_template_id_mail_templates_id_fkey" FOREIGN KEY ("welcome_template_id") REFERENCES "mail_templates"("id");
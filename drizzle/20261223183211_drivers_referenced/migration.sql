ALTER TABLE "products" ADD CONSTRAINT "products_module_panels_name_fkey" FOREIGN KEY ("module") REFERENCES "panels"("name");--> statement-breakpoint
ALTER TABLE "servers" ADD CONSTRAINT "servers_module_panels_name_fkey" FOREIGN KEY ("module") REFERENCES "panels"("name");--> statement-breakpoint
ALTER TABLE "tlds" ADD CONSTRAINT "tlds_registrar_registrars_name_fkey" FOREIGN KEY ("registrar") REFERENCES "registrars"("name");--> statement-breakpoint
ALTER TABLE "customers" ADD CONSTRAINT "customers_gateway_gateways_name_fkey" FOREIGN KEY ("gateway") REFERENCES "gateways"("name") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "pay_methods" ADD CONSTRAINT "pay_methods_gateway_gateways_name_fkey" FOREIGN KEY ("gateway") REFERENCES "gateways"("name") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "deliveries" ADD CONSTRAINT "deliveries_access_point_access_points_name_fkey" FOREIGN KEY ("access_point") REFERENCES "access_points"("name") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "domains" ADD CONSTRAINT "domains_registrar_registrars_name_fkey" FOREIGN KEY ("registrar") REFERENCES "registrars"("name");--> statement-breakpoint
ALTER TABLE "domains" ADD CONSTRAINT "domains_ordered_from_registrars_name_fkey" FOREIGN KEY ("ordered_from") REFERENCES "registrars"("name");--> statement-breakpoint
ALTER TABLE "domains" ADD CONSTRAINT "domains_gateway_gateways_name_fkey" FOREIGN KEY ("gateway") REFERENCES "gateways"("name") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_gateway_gateways_name_fkey" FOREIGN KEY ("gateway") REFERENCES "gateways"("name") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "services" ADD CONSTRAINT "services_gateway_gateways_name_fkey" FOREIGN KEY ("gateway") REFERENCES "gateways"("name") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "ways" ADD CONSTRAINT "ways_gateway_gateways_name_fkey" FOREIGN KEY ("gateway") REFERENCES "gateways"("name") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "deliveries" ADD CONSTRAINT "deliveries_asked" CHECK ("state" <> 'transit' or "access_point" is not null);--> statement-breakpoint
ALTER TABLE "deliveries" DROP CONSTRAINT "deliveries_reference", ADD CONSTRAINT "deliveries_reference" CHECK ("access_point" is null or "reference" is not null);
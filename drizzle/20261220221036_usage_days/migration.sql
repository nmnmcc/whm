CREATE TABLE "usage_days" (
	"service_id" uuid,
	"day" date,
	"disk_megabytes" integer NOT NULL,
	"disk_limit" integer,
	"traffic_megabytes" integer,
	"traffic_limit" integer,
	CONSTRAINT "usage_days_pkey" PRIMARY KEY("service_id","day"),
	CONSTRAINT "usage_days_sizes" CHECK ("disk_megabytes" >= 0 and "traffic_megabytes" >= 0)
);
--> statement-breakpoint
CREATE INDEX "usage_days_day_index" ON "usage_days" ("day");--> statement-breakpoint
ALTER TABLE "usage_days" ADD CONSTRAINT "usage_days_service_id_services_id_fkey" FOREIGN KEY ("service_id") REFERENCES "services"("id") ON DELETE CASCADE;
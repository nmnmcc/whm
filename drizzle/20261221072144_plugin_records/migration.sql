CREATE TABLE "plugin_records" (
	"plugin" text,
	"key" text,
	"value" text NOT NULL,
	"updated_at" timestamptz DEFAULT now() NOT NULL,
	CONSTRAINT "plugin_records_pkey" PRIMARY KEY("plugin","key")
);

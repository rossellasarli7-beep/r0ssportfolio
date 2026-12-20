CREATE TABLE "photos" (
	"slot" integer PRIMARY KEY,
	"image_key" text,
	"caption" text,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "portfolio_settings" (
	"id" text PRIMARY KEY,
	"pages" integer NOT NULL
);

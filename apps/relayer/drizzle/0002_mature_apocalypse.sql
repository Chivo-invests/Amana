CREATE TABLE "milestones" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"invoice_id" bigint NOT NULL,
	"title" text NOT NULL,
	"description" text,
	"deliverable_urls" jsonb DEFAULT '[]'::jsonb,
	"status" text DEFAULT 'pending' NOT NULL,
	"amount" numeric(20, 7),
	"sort_order" integer DEFAULT 0 NOT NULL,
	"submitted_at" timestamp with time zone,
	"reviewed_at" timestamp with time zone,
	"review_note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "invoices" ADD COLUMN "auto_release_enabled" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "invoices" ADD COLUMN "auto_release_max_usd" numeric(20, 7);--> statement-breakpoint
ALTER TABLE "invoices" ADD COLUMN "auto_release_confidence_min" numeric(4, 3) DEFAULT '0.850';--> statement-breakpoint
ALTER TABLE "invoices" ADD COLUMN "review_window_hours" integer DEFAULT 24 NOT NULL;--> statement-breakpoint
ALTER TABLE "milestones" ADD CONSTRAINT "milestones_invoice_id_invoices_id_fk" FOREIGN KEY ("invoice_id") REFERENCES "public"."invoices"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "milestones_invoice_id_idx" ON "milestones" USING btree ("invoice_id");--> statement-breakpoint
CREATE INDEX "milestones_status_idx" ON "milestones" USING btree ("status");
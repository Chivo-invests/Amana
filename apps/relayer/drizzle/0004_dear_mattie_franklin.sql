CREATE TABLE "ai_release_runs" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"invoice_id" bigint NOT NULL,
	"milestone_id" bigint,
	"prompt_version" text NOT NULL,
	"input_snapshot" jsonb,
	"recommendation" text,
	"release_percent" numeric(6, 2),
	"confidence" numeric(4, 3),
	"reasons" jsonb,
	"risks" jsonb,
	"raw_response" text,
	"guardrail_result" text,
	"tx_hash" text,
	"error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "ai_release_runs" ADD CONSTRAINT "ai_release_runs_invoice_id_invoices_id_fk" FOREIGN KEY ("invoice_id") REFERENCES "public"."invoices"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_release_runs" ADD CONSTRAINT "ai_release_runs_milestone_id_milestones_id_fk" FOREIGN KEY ("milestone_id") REFERENCES "public"."milestones"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ai_release_runs_invoice_id_idx" ON "ai_release_runs" USING btree ("invoice_id");--> statement-breakpoint
CREATE INDEX "ai_release_runs_milestone_id_idx" ON "ai_release_runs" USING btree ("milestone_id");--> statement-breakpoint
CREATE INDEX "ai_release_runs_created_at_idx" ON "ai_release_runs" USING btree ("created_at");
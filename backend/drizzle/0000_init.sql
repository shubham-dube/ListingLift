CREATE TYPE "public"."provider_call_status" AS ENUM('succeeded', 'failed');--> statement-breakpoint
CREATE TYPE "public"."provider_operation" AS ENUM('fetch_listing', 'generate', 'repair');--> statement-breakpoint
CREATE TYPE "public"."run_status" AS ENUM('queued', 'fetching', 'optimizing', 'completed', 'failed');--> statement-breakpoint
CREATE TABLE "listing_snapshots" (
	"id" uuid PRIMARY KEY NOT NULL,
	"product_id" uuid NOT NULL,
	"content_hash" text NOT NULL,
	"title" text NOT NULL,
	"bullets" text[] DEFAULT '{}'::text[] NOT NULL,
	"description" text,
	"brand" text,
	"category_path" text[] DEFAULT '{}'::text[] NOT NULL,
	"image_url" text,
	"extraction_warnings" text[] DEFAULT '{}'::text[] NOT NULL,
	"first_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "snapshots_hash_chk" CHECK (length("listing_snapshots"."content_hash") = 64)
);
--> statement-breakpoint
CREATE TABLE "products" (
	"id" uuid PRIMARY KEY NOT NULL,
	"marketplace" text NOT NULL,
	"asin" text NOT NULL,
	"title" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_run_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "products_marketplace_chk" CHECK ("products"."marketplace" ~ '^[A-Z]{2}$'),
	CONSTRAINT "products_asin_chk" CHECK ("products"."asin" ~ '^[A-Z0-9]{10}$')
);
--> statement-breakpoint
CREATE TABLE "provider_calls" (
	"id" uuid PRIMARY KEY NOT NULL,
	"run_id" uuid NOT NULL,
	"operation" "provider_operation" NOT NULL,
	"provider" text NOT NULL,
	"model" text,
	"attempt" smallint NOT NULL,
	"status" "provider_call_status" NOT NULL,
	"error_code" text,
	"http_status" smallint,
	"input_tokens" integer,
	"output_tokens" integer,
	"cache_read_tokens" integer,
	"cache_write_tokens" integer,
	"cost_usd" numeric(12, 6),
	"started_at" timestamp with time zone NOT NULL,
	"duration_ms" integer NOT NULL,
	CONSTRAINT "provider_calls_attempt_chk" CHECK ("provider_calls"."attempt" >= 1),
	CONSTRAINT "provider_calls_duration_chk" CHECK ("provider_calls"."duration_ms" >= 0),
	CONSTRAINT "provider_calls_tokens_chk" CHECK (coalesce("provider_calls"."input_tokens", 0) >= 0 AND coalesce("provider_calls"."output_tokens", 0) >= 0
        AND coalesce("provider_calls"."cache_read_tokens", 0) >= 0 AND coalesce("provider_calls"."cache_write_tokens", 0) >= 0),
	CONSTRAINT "provider_calls_cost_chk" CHECK ("provider_calls"."cost_usd" IS NULL OR "provider_calls"."cost_usd" >= 0)
);
--> statement-breakpoint
CREATE TABLE "runs" (
	"id" uuid PRIMARY KEY NOT NULL,
	"product_id" uuid NOT NULL,
	"snapshot_id" uuid,
	"status" "run_status" DEFAULT 'queued' NOT NULL,
	"force_refresh" boolean DEFAULT false NOT NULL,
	"idempotency_key" text,
	"llm_provider" text NOT NULL,
	"llm_model" text NOT NULL,
	"prompt_version" text NOT NULL,
	"optimized_title" text,
	"optimized_bullets" text[],
	"optimized_description" text,
	"keywords" jsonb,
	"rationale" jsonb,
	"change_summary" text,
	"issues" jsonb,
	"original_score" smallint,
	"optimized_score" smallint,
	"score_breakdown" jsonb,
	"error_code" text,
	"error_message" text,
	"total_cost_usd" numeric(12, 6),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"started_at" timestamp with time zone,
	"finished_at" timestamp with time zone,
	CONSTRAINT "runs_original_score_chk" CHECK ("runs"."original_score" IS NULL OR "runs"."original_score" BETWEEN 0 AND 100),
	CONSTRAINT "runs_optimized_score_chk" CHECK ("runs"."optimized_score" IS NULL OR "runs"."optimized_score" BETWEEN 0 AND 100),
	CONSTRAINT "runs_completed_result_chk" CHECK ("runs"."status" <> 'completed' OR ("runs"."snapshot_id" IS NOT NULL AND "runs"."optimized_title" IS NOT NULL
        AND "runs"."optimized_bullets" IS NOT NULL AND "runs"."optimized_description" IS NOT NULL
        AND "runs"."keywords" IS NOT NULL AND "runs"."issues" IS NOT NULL
        AND "runs"."original_score" IS NOT NULL AND "runs"."optimized_score" IS NOT NULL)),
	CONSTRAINT "runs_failed_error_chk" CHECK ("runs"."status" <> 'failed' OR "runs"."error_code" IS NOT NULL),
	CONSTRAINT "runs_finished_at_chk" CHECK (("runs"."status" IN ('completed', 'failed')) = ("runs"."finished_at" IS NOT NULL))
);
--> statement-breakpoint
ALTER TABLE "listing_snapshots" ADD CONSTRAINT "listing_snapshots_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "provider_calls" ADD CONSTRAINT "provider_calls_run_id_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "runs" ADD CONSTRAINT "runs_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "runs" ADD CONSTRAINT "runs_snapshot_id_listing_snapshots_id_fk" FOREIGN KEY ("snapshot_id") REFERENCES "public"."listing_snapshots"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "snapshots_product_hash_uidx" ON "listing_snapshots" USING btree ("product_id","content_hash");--> statement-breakpoint
CREATE INDEX "snapshots_product_seen_idx" ON "listing_snapshots" USING btree ("product_id","last_seen_at" DESC NULLS LAST);--> statement-breakpoint
CREATE UNIQUE INDEX "products_marketplace_asin_uidx" ON "products" USING btree ("marketplace","asin");--> statement-breakpoint
CREATE INDEX "products_last_run_idx" ON "products" USING btree ("last_run_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "provider_calls_run_idx" ON "provider_calls" USING btree ("run_id","started_at");--> statement-breakpoint
CREATE INDEX "runs_product_created_idx" ON "runs" USING btree ("product_id","created_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "runs_snapshot_idx" ON "runs" USING btree ("snapshot_id");--> statement-breakpoint
CREATE UNIQUE INDEX "runs_idempotency_key_uidx" ON "runs" USING btree ("idempotency_key") WHERE "runs"."idempotency_key" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "runs_active_idx" ON "runs" USING btree ("updated_at") WHERE "runs"."status" IN ('queued', 'fetching', 'optimizing');
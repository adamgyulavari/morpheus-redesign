import { type MigrateDownArgs, type MigrateUpArgs, sql } from '@payloadcms/db-postgres';

// Kedvezmények (lib/pricing): the coupons, an order's lines and discounts, the price a payment was
// started for. The students' Nyitott Műhely discount (a setting until now) becomes the first
// coupon, "Morpheus hallgató"; its checkout line in Felületi szövegek becomes any discount's line.
const discountText = JSON.stringify({ discount: '{label} (−{percent}%)' });
const studentText = JSON.stringify({ studentPrice: 'Hallgatói ár (−{percent}%)' });

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_coupons_scope_kinds" AS ENUM('workshop', 'beginner', 'show', 'monthlyFee');
  CREATE TYPE "public"."enum_coupons_blocks_role_role" AS ENUM('admin', 'staff', 'student', 'guest');
  CREATE TYPE "public"."enum_coupons_value_type" AS ENUM('percent');
  CREATE TYPE "public"."enum_coupons_trigger" AS ENUM('automatic', 'code');
  CREATE TABLE "orders_items" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"label" varchar,
  	"quantity" numeric,
  	"unit_price" numeric,
  	"total" numeric
  );
  
  CREATE TABLE "orders_discounts" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"coupon_id" integer,
  	"label" varchar,
  	"percent" numeric,
  	"amount" numeric
  );
  
  CREATE TABLE "coupons_scope_kinds" (
  	"order" integer NOT NULL,
  	"parent_id" integer NOT NULL,
  	"value" "enum_coupons_scope_kinds",
  	"id" serial PRIMARY KEY NOT NULL
  );
  
  CREATE TABLE "coupons_blocks_role" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"_path" text NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"role" "enum_coupons_blocks_role_role" NOT NULL,
  	"block_name" varchar
  );
  
  CREATE TABLE "coupons_blocks_min_items" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"_path" text NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"count" numeric NOT NULL,
  	"block_name" varchar
  );
  
  CREATE TABLE "coupons_blocks_min_quantity" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"_path" text NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"count" numeric NOT NULL,
  	"block_name" varchar
  );
  
  CREATE TABLE "coupons" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"label" varchar NOT NULL,
  	"active" boolean DEFAULT true,
  	"value_type" "enum_coupons_value_type" DEFAULT 'percent' NOT NULL,
  	"value_amount" numeric NOT NULL,
  	"trigger" "enum_coupons_trigger" DEFAULT 'automatic' NOT NULL,
  	"code" varchar,
  	"valid_from" timestamp(3) with time zone,
  	"valid_until" timestamp(3) with time zone,
  	"owner_id" integer,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "coupons_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" integer NOT NULL,
  	"path" varchar NOT NULL,
  	"shows_id" integer
  );
  
  ALTER TABLE "payments" ADD COLUMN "pricing" jsonb;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "coupons_id" integer;
  ALTER TABLE "orders_items" ADD CONSTRAINT "orders_items_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."orders"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "orders_discounts" ADD CONSTRAINT "orders_discounts_coupon_id_coupons_id_fk" FOREIGN KEY ("coupon_id") REFERENCES "public"."coupons"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "orders_discounts" ADD CONSTRAINT "orders_discounts_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."orders"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "coupons_scope_kinds" ADD CONSTRAINT "coupons_scope_kinds_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."coupons"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "coupons_blocks_role" ADD CONSTRAINT "coupons_blocks_role_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."coupons"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "coupons_blocks_min_items" ADD CONSTRAINT "coupons_blocks_min_items_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."coupons"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "coupons_blocks_min_quantity" ADD CONSTRAINT "coupons_blocks_min_quantity_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."coupons"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "coupons" ADD CONSTRAINT "coupons_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "coupons_rels" ADD CONSTRAINT "coupons_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."coupons"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "coupons_rels" ADD CONSTRAINT "coupons_rels_shows_fk" FOREIGN KEY ("shows_id") REFERENCES "public"."shows"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "orders_items_order_idx" ON "orders_items" USING btree ("_order");
  CREATE INDEX "orders_items_parent_id_idx" ON "orders_items" USING btree ("_parent_id");
  CREATE INDEX "orders_discounts_order_idx" ON "orders_discounts" USING btree ("_order");
  CREATE INDEX "orders_discounts_parent_id_idx" ON "orders_discounts" USING btree ("_parent_id");
  CREATE INDEX "orders_discounts_coupon_idx" ON "orders_discounts" USING btree ("coupon_id");
  CREATE INDEX "coupons_scope_kinds_order_idx" ON "coupons_scope_kinds" USING btree ("order");
  CREATE INDEX "coupons_scope_kinds_parent_idx" ON "coupons_scope_kinds" USING btree ("parent_id");
  CREATE INDEX "coupons_blocks_role_order_idx" ON "coupons_blocks_role" USING btree ("_order");
  CREATE INDEX "coupons_blocks_role_parent_id_idx" ON "coupons_blocks_role" USING btree ("_parent_id");
  CREATE INDEX "coupons_blocks_role_path_idx" ON "coupons_blocks_role" USING btree ("_path");
  CREATE INDEX "coupons_blocks_min_items_order_idx" ON "coupons_blocks_min_items" USING btree ("_order");
  CREATE INDEX "coupons_blocks_min_items_parent_id_idx" ON "coupons_blocks_min_items" USING btree ("_parent_id");
  CREATE INDEX "coupons_blocks_min_items_path_idx" ON "coupons_blocks_min_items" USING btree ("_path");
  CREATE INDEX "coupons_blocks_min_quantity_order_idx" ON "coupons_blocks_min_quantity" USING btree ("_order");
  CREATE INDEX "coupons_blocks_min_quantity_parent_id_idx" ON "coupons_blocks_min_quantity" USING btree ("_parent_id");
  CREATE INDEX "coupons_blocks_min_quantity_path_idx" ON "coupons_blocks_min_quantity" USING btree ("_path");
  CREATE UNIQUE INDEX "coupons_code_idx" ON "coupons" USING btree ("code");
  CREATE INDEX "coupons_valid_from_idx" ON "coupons" USING btree ("valid_from");
  CREATE INDEX "coupons_valid_until_idx" ON "coupons" USING btree ("valid_until");
  CREATE INDEX "coupons_owner_idx" ON "coupons" USING btree ("owner_id");
  CREATE INDEX "coupons_updated_at_idx" ON "coupons" USING btree ("updated_at");
  CREATE INDEX "coupons_created_at_idx" ON "coupons" USING btree ("created_at");
  CREATE INDEX "coupons_rels_order_idx" ON "coupons_rels" USING btree ("order");
  CREATE INDEX "coupons_rels_parent_idx" ON "coupons_rels" USING btree ("parent_id");
  CREATE INDEX "coupons_rels_path_idx" ON "coupons_rels" USING btree ("path");
  CREATE INDEX "coupons_rels_shows_id_idx" ON "coupons_rels" USING btree ("shows_id");
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_coupons_fk" FOREIGN KEY ("coupons_id") REFERENCES "public"."coupons"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "payload_locked_documents_rels_coupons_id_idx" ON "payload_locked_documents_rels" USING btree ("coupons_id");`);

  // the student discount, as it was set (0: off — kept, not in effect)
  await db.execute(sql`
  WITH s AS (
    SELECT coalesce((SELECT "student_discount_percent" FROM "application_settings" LIMIT 1), 50) AS p
  ), c AS (
    INSERT INTO "coupons" ("label", "active", "value_type", "value_amount", "trigger")
    SELECT 'Morpheus hallgató', p > 0, 'percent', p, 'automatic' FROM s
    RETURNING "id"
  ), k AS (
    INSERT INTO "coupons_scope_kinds" ("order", "parent_id", "value") SELECT 1, "id", 'workshop' FROM c
  )
  INSERT INTO "coupons_blocks_role" ("_order", "_parent_id", "_path", "id", "role")
  SELECT 1, "id", 'conditions', substr(md5(random()::text), 1, 24), 'student' FROM c;
  ALTER TABLE "application_settings" DROP COLUMN "student_discount_percent";`);
  await db.execute(sql`
  UPDATE "ui_texts" SET "texts" = jsonb_set("texts", '{checkout}', (coalesce("texts"->'checkout', '{}') - 'studentPrice') || ${discountText}::jsonb, true)
  WHERE "lang" = 'hu';`);
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
  ALTER TABLE "application_settings" ADD COLUMN "student_discount_percent" numeric DEFAULT 50 NOT NULL;
  UPDATE "application_settings" SET "student_discount_percent" = coalesce((
    SELECT CASE WHEN c."active" THEN c."value_amount" ELSE 0 END FROM "coupons" c WHERE c."label" = 'Morpheus hallgató' ORDER BY c."id" LIMIT 1
  ), 50);`);
  await db.execute(sql`
  UPDATE "ui_texts" SET "texts" = jsonb_set("texts", '{checkout}', (coalesce("texts"->'checkout', '{}') - 'discount') || ${studentText}::jsonb, true)
  WHERE "lang" = 'hu';`);
  await db.execute(sql`
   ALTER TABLE "orders_items" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "orders_discounts" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "coupons_scope_kinds" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "coupons_blocks_role" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "coupons_blocks_min_items" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "coupons_blocks_min_quantity" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "coupons" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "coupons_rels" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "orders_items" CASCADE;
  DROP TABLE "orders_discounts" CASCADE;
  DROP TABLE "coupons_scope_kinds" CASCADE;
  DROP TABLE "coupons_blocks_role" CASCADE;
  DROP TABLE "coupons_blocks_min_items" CASCADE;
  DROP TABLE "coupons_blocks_min_quantity" CASCADE;
  DROP TABLE "coupons" CASCADE;
  DROP TABLE "coupons_rels" CASCADE;
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT IF EXISTS "payload_locked_documents_rels_coupons_fk";
  
  DROP INDEX IF EXISTS "payload_locked_documents_rels_coupons_id_idx";
  ALTER TABLE "payments" DROP COLUMN "pricing";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "coupons_id";
  DROP TYPE "public"."enum_coupons_scope_kinds";
  DROP TYPE "public"."enum_coupons_blocks_role_role";
  DROP TYPE "public"."enum_coupons_value_type";
  DROP TYPE "public"."enum_coupons_trigger";`)
}

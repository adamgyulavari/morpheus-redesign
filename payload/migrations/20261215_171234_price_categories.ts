import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_shows_booking_price_categories_color" AS ENUM('green', 'blue', 'yellow', 'purple', 'pink');
  CREATE TABLE "shows_booking_price_categories_areas" (
  	"_order" integer NOT NULL,
  	"_parent_id" varchar NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"sections" jsonb,
  	"rows" varchar
  );
  
  CREATE TABLE "shows_booking_price_categories" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"name" varchar,
  	"price" numeric,
  	"color" "enum_shows_booking_price_categories_color"
  );
  
  ALTER TABLE "orders_items" ADD COLUMN "show" numeric;
  ALTER TABLE "orders_items" ADD COLUMN "category" varchar;
  ALTER TABLE "shows_booking_price_categories_areas" ADD CONSTRAINT "shows_booking_price_categories_areas_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."shows_booking_price_categories"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "shows_booking_price_categories" ADD CONSTRAINT "shows_booking_price_categories_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."shows"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "shows_booking_price_categories_areas_order_idx" ON "shows_booking_price_categories_areas" USING btree ("_order");
  CREATE INDEX "shows_booking_price_categories_areas_parent_id_idx" ON "shows_booking_price_categories_areas" USING btree ("_parent_id");
  CREATE INDEX "shows_booking_price_categories_order_idx" ON "shows_booking_price_categories" USING btree ("_order");
  CREATE INDEX "shows_booking_price_categories_parent_id_idx" ON "shows_booking_price_categories" USING btree ("_parent_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   DROP TABLE "shows_booking_price_categories_areas" CASCADE;
  DROP TABLE "shows_booking_price_categories" CASCADE;
  ALTER TABLE "orders_items" DROP COLUMN "show";
  ALTER TABLE "orders_items" DROP COLUMN "category";
  DROP TYPE "public"."enum_shows_booking_price_categories_color";`)
}

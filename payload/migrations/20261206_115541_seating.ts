import { type MigrateDownArgs, type MigrateUpArgs, sql } from '@payloadcms/db-postgres';

// Seated shows: a venue's seat map, a show's frozen copy and blocked seats, the seats taken (seat_reservations), a ticket's seat.

// Felületi szövegek: the seat picker's texts (payload/ui-catalogue.ts seating), their first wording.
const SEATING = {
  "heading": "Válaszd ki a helyeidet",
  "count": "Jegyek száma",
  "wishes": "Hol ülnél szívesen?",
  "wishBest": "A legjobb helyek",
  "wishNear": "Közel a színpadhoz",
  "wishCentre": "Középen",
  "wishAisle": "Folyosó mellett",
  "wishBalcony": "Az erkélyen",
  "together": "Együtt",
  "single": "Egyenként",
  "hint": "Koppints a térképre, vagy húzd a kijelölt helyeket oda, ahol ülni szeretnétek.",
  "zoom": "Nagyítás",
  "zoomOut": "Kicsinyítés",
  "zoomDone": "Kész",
  "zoomHint": "Húzással mozgatod a térképet, koppintással oda ülteted a csoportot.",
  "stage": "Színpad",
  "view": "Innen látod a színpadot",
  "viewFront": "Az első sorban ülsz",
  "viewRows": "{count} sor van előtted",
  "viewBalcony": "Az erkélyről, felülről látod",
  "viewSide": "kissé oldalról",
  "viewClose": "Közel ülsz: a színpad széleit kicsit oldalra fordulva látod.",
  "chosen": "A helyeid",
  "none": "Válassz helyet a térképen.",
  "seat": "{section}, {row} sor, {seat} szék",
  "row": "{section}, {row} sor, {seats} szék",
  "tagSeat": "{row} sor, {seat} szék",
  "tagRow": "{row} sor, {seats} szék",
  "apart": "A helyek nem egymás mellett vannak.",
  "noBlock": "Nincs {count} szabad hely egymás mellett. Válassz egyenként a térképen.",
  "next": "Tovább az adataidhoz",
  "change": "Másik helyet választok",
  "gone": "Közben elkelt néhány kiválasztott hely. Válassz helyettük másikat.",
  "choose": "Válaszd ki a helyeidet a térképen.",
  "free": "Szabad",
  "mine": "A tiéd",
  "taken": "Foglalt",
  "unavailable": "Nem elérhető",
  "map": "A nézőtér: válassz széket",
  "ticketSeat": "Hely",
  "ticketNoSeat": "Ehhez a jegyhez még nincs hely: válassz a fiókodban.",
  "lateTitle": "Válassz új helyet",
  "lateText": "A fizetésed a foglalási idő lejárta után érkezett, és közben {count} kiválasztott helyed elkelt. A jegyeid érvényesek: válassz helyet mindegyiknek. A megmaradt helyeidet kijelöltük, de át is ülhettek, hogy egymás mellett legyetek.",
  "lateButton": "Helyet választok",
  "lateSave": "Ezeket kérem",
  "lateEmail": "A fizetésed a foglalási idő lejárta után érkezett, és közben a kiválasztott helyek egy része elkelt. A jegyeid érvényesek: a lenti gombbal válassz hozzájuk új helyet."
};

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
  UPDATE "ui_texts" SET "texts" = jsonb_set("texts", '{seating}', ${JSON.stringify(SEATING)}::jsonb, true)
  WHERE "lang" = 'hu';`);
  await db.execute(sql`
   -- a new date isn't on sale until staff tick Foglalható (existing dates keep theirs)
  ALTER TABLE "shows" ALTER COLUMN "booking_open" SET DEFAULT false;
  CREATE TYPE "public"."enum_shows_booking_seating" AS ENUM('general', 'seated');
  CREATE TABLE "shows_booking_blocked" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"seats" jsonb,
  	"note" varchar
  );
  
  CREATE TABLE "seat_reservations" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"show_id" integer NOT NULL,
  	"seat" varchar NOT NULL,
  	"application_id" integer,
  	"expires_at" timestamp(3) with time zone,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  ALTER TABLE "shows" ADD COLUMN "booking_seating" "enum_shows_booking_seating" DEFAULT 'general';
  ALTER TABLE "shows" ADD COLUMN "booking_seat_map" jsonb;
  ALTER TABLE "venues" ADD COLUMN "seat_map" jsonb;
  ALTER TABLE "applications_tickets" ADD COLUMN "seat" varchar;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "seat_reservations_id" integer;
  ALTER TABLE "shows_booking_blocked" ADD CONSTRAINT "shows_booking_blocked_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."shows"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "seat_reservations" ADD CONSTRAINT "seat_reservations_show_id_shows_id_fk" FOREIGN KEY ("show_id") REFERENCES "public"."shows"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "seat_reservations" ADD CONSTRAINT "seat_reservations_application_id_applications_id_fk" FOREIGN KEY ("application_id") REFERENCES "public"."applications"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "shows_booking_blocked_order_idx" ON "shows_booking_blocked" USING btree ("_order");
  CREATE INDEX "shows_booking_blocked_parent_id_idx" ON "shows_booking_blocked" USING btree ("_parent_id");
  CREATE INDEX "seat_reservations_show_idx" ON "seat_reservations" USING btree ("show_id");
  CREATE INDEX "seat_reservations_application_idx" ON "seat_reservations" USING btree ("application_id");
  CREATE INDEX "seat_reservations_expires_at_idx" ON "seat_reservations" USING btree ("expires_at");
  CREATE INDEX "seat_reservations_updated_at_idx" ON "seat_reservations" USING btree ("updated_at");
  CREATE INDEX "seat_reservations_created_at_idx" ON "seat_reservations" USING btree ("created_at");
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_seat_reservations_fk" FOREIGN KEY ("seat_reservations_id") REFERENCES "public"."seat_reservations"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "payload_locked_documents_rels_seat_reservations_id_idx" ON "payload_locked_documents_rels" USING btree ("seat_reservations_id");`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
  ALTER TABLE "shows" ALTER COLUMN "booking_open" SET DEFAULT true;
  UPDATE "ui_texts" SET "texts" = "texts" - 'seating' WHERE "lang" = 'hu';`);
  await db.execute(sql`
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT IF EXISTS "payload_locked_documents_rels_seat_reservations_fk";
  DROP INDEX IF EXISTS "payload_locked_documents_rels_seat_reservations_id_idx";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "seat_reservations_id";
  DROP TABLE "shows_booking_blocked" CASCADE;
  DROP TABLE "seat_reservations" CASCADE;
  ALTER TABLE "shows" DROP COLUMN "booking_seating";
  ALTER TABLE "shows" DROP COLUMN "booking_seat_map";
  ALTER TABLE "venues" DROP COLUMN "seat_map";
  ALTER TABLE "applications_tickets" DROP COLUMN "seat";
  DROP TYPE "public"."enum_shows_booking_seating";`);
}

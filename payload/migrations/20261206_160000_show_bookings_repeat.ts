import { type MigrateDownArgs, type MigrateUpArgs, sql } from '@payloadcms/db-postgres';

// Show tickets may be bought more than once (more friends come along): one person, one show — any
// number of bookings, but only one unpaid order at a time; with one, a new checkout asks first
// (change it, or wait for its payment) — its texts.
const TEXTS = {
  "unfinishedTitle": "Folyamatban lévő rendelésed van",
  "unfinishedText": "Erre az előadásra van egy {count} jegyes rendelésed, amelynek a fizetését még nem kaptuk meg.",
  "unfinishedPaid": "Már fizettem, figyeljétek tovább",
  "unfinishedChange": "Módosítani szeretném (még nem fizettem)",
  "unfinishedChangeNote": "A korábbi, ki nem fizetett rendelésedet elvetjük, és ez lép a helyére.",
  "unfinishedFound": "Erre az előadásra van egy rendelésed, amelynek a fizetését még nem kaptuk meg. Ha már fizettél, nincs teendőd: amint megérkezik, e-mailben visszaigazoljuk. Ha módosítani szeretnéd, jelöld be lent, és küldd el újra.",
  "unfinishedSignIn": "Ehhez az e-mail-címhez már tartozik egy rendelés erre az előadásra, amelynek a fizetését még nem kaptuk meg. Ha már fizettél, nincs teendőd: amint megérkezik, e-mailben visszaigazoljuk. Ha módosítanád, jelentkezz be ezzel a címmel, és indítsd újra a vásárlást.",
  "unfinishedWatching": "A fizetésedről még nem kaptunk visszaigazolást. Ha már fizettél, nincs teendőd: amint megérkezik, e-mailben visszaigazoljuk, és a jegyeid a fiókodban is megjelennek. Ha mégsem fizettél, itt befejezheted.",
  "alreadyHave": "Erre az előadásra már van jegyed!",
  "renewSeatsGone": "Amíg a fizetésre vártunk, a székeid egy részét már másnak adtuk el. Indíts új vásárlást az előadás oldaláról, és válassz helyeket."
};

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
  UPDATE "ui_texts" SET "texts" = jsonb_set("texts", '{showBooking}', coalesce("texts"->'showBooking', '{}'::jsonb) || ${JSON.stringify(TEXTS)}::jsonb, true)
  WHERE "lang" = 'hu';`);
  await db.execute(sql`
  DROP INDEX IF EXISTS "applications_one_active_per_show";
  CREATE UNIQUE INDEX "applications_one_held_per_show" ON "applications" ("user_id", "show_id")
    WHERE "show_id" IS NOT NULL AND "status" = 'held';`);
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
  UPDATE "ui_texts" SET "texts" = jsonb_set("texts", '{showBooking}', ("texts"->'showBooking') ${sql.raw(Object.keys(TEXTS).map((k) => `- '${k}'`).join(' '))}, true)
  WHERE "lang" = 'hu';`);
  // the old one-booking-per-show rule comes back only if the data still allows it (after repeat
  // purchases it can't: someone has two bookings for a show — then the held-only rule stays)
  await db.execute(sql`
  DO $$ BEGIN
    IF NOT EXISTS (
      SELECT 1 FROM "applications" WHERE "show_id" IS NOT NULL AND "status" IN ('held', 'registered')
      GROUP BY "user_id", "show_id" HAVING count(*) > 1
    ) THEN
      DROP INDEX IF EXISTS "applications_one_held_per_show";
      CREATE UNIQUE INDEX "applications_one_active_per_show" ON "applications" ("user_id", "show_id")
        WHERE "show_id" IS NOT NULL AND "status" IN ('held', 'registered');
    ELSE
      RAISE NOTICE 'applications_one_active_per_show not restored: someone has several bookings for a show';
    END IF;
  END $$;`);
}

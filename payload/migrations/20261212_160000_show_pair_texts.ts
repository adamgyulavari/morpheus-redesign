import { type MigrateDownArgs, type MigrateUpArgs, sql } from '@payloadcms/db-postgres';

// Felületi szövegek: "Mindkét előadásra kérek jegyet" on a show's checkout (two shows of a coupon
// bought together). Only the missing ones are added; a text already there stays.
const PAIR_TEXTS = {
  pairSwitch: 'Mindkét előadásra kérek jegyet',
  pairBadge: '−{percent}% mindkettőre',
  pairWith: '+ {title}',
  pairSamePlace: 'ugyanitt',
  pairSeats: 'mindkét előadásra',
  pairLine: '{title}, {count} jegy',
  pairChangeNote: 'Ez a rendelés erre is szól: {title}. Ha módosítod, az a foglalás is törlődik.',
  pairGone: 'A másik előadásra közben már nem lehet így jegyet venni. Töltsd újra az oldalt, vagy vegyél jegyet csak erre.',
};

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
  UPDATE "ui_texts" SET "texts" = jsonb_set("texts", '{showBooking}', ${JSON.stringify(PAIR_TEXTS)}::jsonb || coalesce("texts"->'showBooking', '{}'::jsonb), true)
  WHERE "lang" = 'hu';`);
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
  UPDATE "ui_texts" SET "texts" = jsonb_set("texts", '{showBooking}', coalesce("texts"->'showBooking', '{}'::jsonb) - ${sql.raw(`ARRAY[${Object.keys(PAIR_TEXTS).map((k) => `'${k}'`).join(', ')}]`)}, true)
  WHERE "lang" = 'hu';`);
}

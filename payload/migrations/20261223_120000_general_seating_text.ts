import { type MigrateDownArgs, type MigrateUpArgs, sql } from '@payloadcms/db-postgres';

// Felületi szövegek: how the seats go at a show without numbered seats, shown at booking, at the
// checkout, on the ticket and in the ticket e-mails. Only a missing one is added.
const TEXTS = { generalSeating: 'Szabad helyfoglalás: a helyeket érkezési sorrendben lehet elfoglalni.' };

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
  UPDATE "ui_texts" SET "texts" = jsonb_set("texts", '{showBooking}', ${JSON.stringify(TEXTS)}::jsonb || coalesce("texts"->'showBooking', '{}'::jsonb), true)
  WHERE "lang" = 'hu';`);
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
  UPDATE "ui_texts" SET "texts" = jsonb_set("texts", '{showBooking}', coalesce("texts"->'showBooking', '{}'::jsonb) - ${sql.raw(`ARRAY[${Object.keys(TEXTS).map((k) => `'${k}'`).join(', ')}]`)}, true)
  WHERE "lang" = 'hu';`);
}

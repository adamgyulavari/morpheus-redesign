import { type MigrateDownArgs, type MigrateUpArgs, sql } from '@payloadcms/db-postgres';

// Felületi szövegek: the seat picker's "Legjobb ár" wish (seats in price categories). Only the
// missing ones are added; a text already there stays.
const TEXTS = { wishCheap: 'Legjobb ár' };

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
  UPDATE "ui_texts" SET "texts" = jsonb_set("texts", '{seating}', ${JSON.stringify(TEXTS)}::jsonb || coalesce("texts"->'seating', '{}'::jsonb), true)
  WHERE "lang" = 'hu';`);
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
  UPDATE "ui_texts" SET "texts" = jsonb_set("texts", '{seating}', coalesce("texts"->'seating', '{}'::jsonb) - ${sql.raw(`ARRAY[${Object.keys(TEXTS).map((k) => `'${k}'`).join(', ')}]`)}, true)
  WHERE "lang" = 'hu';`);
}

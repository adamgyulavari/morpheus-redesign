import { type MigrateDownArgs, type MigrateUpArgs, sql } from '@payloadcms/db-postgres';

// Felületi szövegek: a late payment's new seats in other price categories than paid for; the order
// page's way back to the seats when they went. Only the
// missing ones are added; a text already there stays.
const TEXTS = {
  startOver: 'Helyek választása újra',
  lateCategories:
    'A jegyeid ilyen helyekre szólnak: {categories}. Ugyanennyit válassz mindegyikből (a többi most nem választható).',
};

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

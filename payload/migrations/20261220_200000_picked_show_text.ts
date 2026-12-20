import { type MigrateDownArgs, type MigrateUpArgs, sql } from '@payloadcms/db-postgres';

// Felületi szövegek: the production page opened on a date that isn't the next one
// (/repertoar/<előadás>/<dátum-hely>) labels its hero card with this. Only a missing one is added.
const TEXTS = { pickedShow: 'Időpont' };

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
  UPDATE "ui_texts" SET "texts" = jsonb_set("texts", '{shows}', ${JSON.stringify(TEXTS)}::jsonb || coalesce("texts"->'shows', '{}'::jsonb), true)
  WHERE "lang" = 'hu';`);
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
  UPDATE "ui_texts" SET "texts" = jsonb_set("texts", '{shows}', coalesce("texts"->'shows', '{}'::jsonb) - ${sql.raw(`ARRAY[${Object.keys(TEXTS).map((k) => `'${k}'`).join(', ')}]`)}, true)
  WHERE "lang" = 'hu';`);
}

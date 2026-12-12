import { type MigrateDownArgs, type MigrateUpArgs, sql } from '@payloadcms/db-postgres';

// A show's own ticket limit per booking (Saját foglalás); the shows booked on the site so far take
// the default (Fizetési beállítások), so nothing changes for them.
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
  ALTER TABLE "shows" ADD COLUMN "booking_max_per_booking" numeric;
  UPDATE "shows" SET "booking_max_per_booking" = coalesce(
    (SELECT "show_defaults_max_per_booking" FROM "billing_settings" LIMIT 1), 10
  ) WHERE "booking_mode" = 'internal';`);
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`ALTER TABLE "shows" DROP COLUMN "booking_max_per_booking";`);
}

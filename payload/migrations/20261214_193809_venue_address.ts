import { type MigrateDownArgs, type MigrateUpArgs, sql } from '@payloadcms/db-postgres';

/**
 * Venues: the hall's name, a structured address and an optional short label, in place of
 * "full name / address" and "short name". The existing rows are split by their text:
 * - an address in the name ("1027 Budapest, Frankel Leó út 6.", "VOKE …, 2120 Dunakeszi, …"): the
 *   part before it is the hall (or none);
 * - an address as the short name (Pomáz, Dunakeszi on the live site): the name is the hall, no short name;
 * - otherwise "Hall, Town": the town after the last comma.
 * Our own rooms (Frankel Leó út) get the theatre's name as the hall's.
 * A short name equal to the old name or the hall goes (the hall, or the address, shows instead).
 */

type Row = { id: number; name: string | null; short_name: string | null };
type Parts = { hall: string | null; postalCode: string | null; city: string; street: string | null };

const OURS = 'Morpheus Színműhely';

const ADDRESS = /^(.*?)(?:,\s*)?(\d{4})\s+([^,]+),\s*(.+)$/;

function withAddress(text: string | null): Parts | null {
  const m = text?.trim().match(ADDRESS);
  if (!m) return null;
  const [, hall = '', postalCode = '', city = '', street = ''] = m;
  return { hall: hall.trim() || null, postalCode, city: city.trim(), street: street.trim() };
}

function split(name: string, short: string | null): Parts & { short: string | null } {
  const sameShort = short?.trim() === name.trim() ? null : short?.trim() || null;
  const inName = withAddress(name);
  if (inName) return { ...inName, short: sameShort };
  const inShort = withAddress(short);
  if (inShort && !inShort.hall) return { ...inShort, hall: name.trim(), short: null };
  const comma = name.lastIndexOf(',');
  if (comma > 0)
    return {
      hall: name.slice(0, comma).trim(),
      postalCode: null,
      city: name.slice(comma + 1).trim(),
      street: null,
      short: sameShort,
    };
  return { hall: name.trim(), postalCode: null, city: '', street: null, short: sameShort };
}

/** As lib/venues' venueLabel (kept here: a migration doesn't follow later changes of the app). */
function title(p: Parts): string {
  if (!p.hall) return [[p.postalCode, p.city].filter(Boolean).join(' '), p.street].filter(Boolean).join(', ');
  return p.city && !p.hall.toLowerCase().includes(p.city.toLowerCase()) ? `${p.hall}, ${p.city}` : p.hall;
}

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE "venues" ALTER COLUMN "name" DROP NOT NULL;
    ALTER TABLE "venues" ALTER COLUMN "short_name" DROP NOT NULL;
    ALTER TABLE "venues" ADD COLUMN "address_postal_code" varchar;
    ALTER TABLE "venues" ADD COLUMN "address_city" varchar;
    ALTER TABLE "venues" ADD COLUMN "address_street" varchar;
    ALTER TABLE "venues" ADD COLUMN "title" varchar;`);

  const { rows } = await db.execute(sql`SELECT "id", "name", "short_name" FROM "venues"`);
  for (const row of rows as Row[]) {
    const p = split(row.name ?? '', row.short_name);
    if (p.short === p.hall) p.short = null;
    // our own rooms: the theatre's name (as on Google Maps)
    if (!p.hall && p.street?.startsWith('Frankel Leó')) p.hall = OURS;
    await db.execute(sql`
      UPDATE "venues" SET
        "name" = ${p.hall},
        "short_name" = ${p.short},
        "address_postal_code" = ${p.postalCode},
        "address_city" = ${p.city},
        "address_street" = ${p.street},
        "title" = ${title(p)}
      WHERE "id" = ${row.id}`);
  }

  await db.execute(sql`ALTER TABLE "venues" ALTER COLUMN "address_city" SET NOT NULL;`);
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  // back to "full name / address" and "short name" (both required); our rooms as before, the address alone
  await db.execute(sql`UPDATE "venues" SET "name" = NULL WHERE "name" = ${OURS} AND "address_street" LIKE 'Frankel Leó%'`);
  await db.execute(sql`
    UPDATE "venues" SET
      "name" = concat_ws(', ', NULLIF("name", ''), NULLIF(concat_ws(', ',
        NULLIF(concat_ws(' ', "address_postal_code", NULLIF("address_city", '')), ''), "address_street"), '')),
      "short_name" = COALESCE(NULLIF("short_name", ''), NULLIF("name", ''), "address_street", "address_city");
    ALTER TABLE "venues" ALTER COLUMN "name" SET NOT NULL;
    ALTER TABLE "venues" ALTER COLUMN "short_name" SET NOT NULL;
    ALTER TABLE "venues" DROP COLUMN "address_postal_code";
    ALTER TABLE "venues" DROP COLUMN "address_city";
    ALTER TABLE "venues" DROP COLUMN "address_street";
    ALTER TABLE "venues" DROP COLUMN "title";`);
}

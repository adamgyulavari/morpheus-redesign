import { randomBytes } from 'node:crypto';

import { type MigrateDownArgs, type MigrateUpArgs, sql } from '@payloadcms/db-postgres';

// The ÁSZF the checkout links to (/aszf, /aszf#lemondasi-feltetelek): a placeholder text for
// Morpheus to replace in the admin (Jogi dokumentumok → Általános Szerződési Feltételek). The
// "Lemondási feltételek" section describes what the site actually does (lib/applications, lib/payments).
const text = (t: string, format = 0) => ({ type: 'text', text: t, format, detail: 0, mode: 'normal', style: '', version: 1 });
const p = (t: string, format = 0) => ({
  type: 'paragraph',
  format: '',
  indent: 0,
  version: 1,
  direction: null,
  textFormat: format,
  textStyle: '',
  children: [text(t, format)],
});
const h2 = (t: string) => ({
  type: 'heading',
  tag: 'h2',
  format: '',
  indent: 0,
  version: 1,
  direction: null,
  children: [text(t)],
});

export const body = {
  root: {
    type: 'root',
    format: '',
    indent: 0,
    version: 1,
    direction: null,
    children: [
      p('Ideiglenes szöveg — a Morpheus Színműhely a végleges Általános Szerződési Feltételekre cseréli.', 1),
      h2('A szolgáltató'),
      p('Morpheus Színjátszó Egyesület — székhely, nyilvántartási szám, adószám, elérhetőség: kitöltendő.'),
      h2('Jelentkezés és fizetés'),
      p(
        'A Nyitott Műhely alkalmaira és a kezdő kurzusokra a weboldalon lehet jelentkezni, online fizetéssel. A helyet a fizetés idejére (alapesetben 30 percig) megtartjuk; ha a fizetés addig nem érkezik meg, a hely felszabadul. A sikeres fizetésről e-mailben visszaigazolást és számlát küldünk.',
      ),
      h2('Lemondási feltételek'),
      p(
        'Nyitott Műhely: a jelentkezés legkésőbb 24 órával az alkalom kezdése előtt a fiókban áthelyezhető egy másik időpontra, vagy lemondható. Lemondás esetén a befizetett díjat nem térítjük vissza. Ezután áthelyezni és lemondani már nem lehet.',
      ),
      p(
        'Ha 48 órával az alkalom kezdése előtt nincs meg a minimális létszám, az alkalom elmarad; a jelentkezésed a fiókodban áthelyezheted egy másik időpontra.',
      ),
      h2('Panaszkezelés'),
      p('Kitöltendő.'),
    ],
  },
};

// Plain SQL (not the local API): the API would use today's schema, which a database being built
// from empty doesn't have yet at this point.
export async function up({ db }: MigrateUpArgs): Promise<void> {
  const title = 'Általános Szerződési Feltételek';
  const found = await db.execute(sql`SELECT id FROM legal_pages WHERE slug = 'aszf' LIMIT 1`);
  let doc = found.rows[0]?.id as number | undefined;
  if (doc === undefined) {
    const made = await db.execute(sql`
      INSERT INTO legal_pages (title, body, slug, _status) VALUES (${title}, ${JSON.stringify(body)}::jsonb, 'aszf', 'published')
      RETURNING id`);
    doc = (made.rows[0] as { id: number }).id;
    await db.execute(sql`
      INSERT INTO _legal_pages_v (parent_id, version_title, version_body, version_slug, version__status, version_updated_at, version_created_at, latest)
      VALUES (${doc}, ${title}, ${JSON.stringify(body)}::jsonb, 'aszf', 'published', now(), now(), true)`);
  }
  const page = await db.execute(sql`SELECT id FROM pages WHERE path = '/aszf' LIMIT 1`);
  if (page.rows.length) return;
  const metaTitle = 'Általános Szerződési Feltételek — Morpheus Színműhely';
  const metaDescription = 'A jelentkezés, a fizetés és a lemondás feltételei.';
  const made = await db.execute(sql`
    INSERT INTO pages (title, path, layout, meta_title, meta_description, _status)
    VALUES ('ÁSZF', '/aszf', 'site', ${metaTitle}, ${metaDescription}, 'published') RETURNING id`);
  const id = (made.rows[0] as { id: number }).id;
  const block = randomBytes(12).toString('hex');
  await db.execute(sql`
    INSERT INTO pages_blocks_legal_document (_order, _parent_id, _path, id, document_id)
    VALUES (1, ${id}, 'blocks', ${block}, ${doc})`);
  const v = await db.execute(sql`
    INSERT INTO _pages_v (parent_id, version_title, version_path, version_layout, version_meta_title, version_meta_description, version__status, version_updated_at, version_created_at, latest)
    VALUES (${id}, 'ÁSZF', '/aszf', 'site', ${metaTitle}, ${metaDescription}, 'published', now(), now(), true) RETURNING id`);
  await db.execute(sql`
    INSERT INTO _pages_v_blocks_legal_document (_order, _parent_id, _path, document_id, _uuid)
    VALUES (1, ${(v.rows[0] as { id: number }).id}, 'version.blocks', ${doc}, ${block})`);
}

export async function down({ payload, req }: MigrateDownArgs): Promise<void> {
  await payload.delete({ collection: 'pages', where: { path: { equals: '/aszf' } }, req });
  await payload.delete({ collection: 'legalPages', where: { slug: { equals: 'aszf' } }, req });
}

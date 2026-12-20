/**
 * The end-to-end tests' data, on an empty, migrated database (e2e/global-setup.ts runs it):
 * `payload run e2e/seed.ts`. Writes what the tests need to e2e/.data.json (the shows' codes).
 *
 * - a venue with a small seat map: two sections, rows 1–4, ten seats each;
 * - "E2E Szabad ülés": general admission, 4 000 Ft, a 10%-off coupon from 10 tickets;
 * - "E2E Páros A" / "E2E Páros B": two general shows with a 10%-off coupon for both together;
 * - "E2E Számozott": seated, categories A (rows 1–2, 5 900), B (row 3, 4 900), C (row 4, 3 900);
 * - "E2E Ingyenes": seated, free (registration).
 */
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

import config from '@payload-config';
import { getPayload } from 'payload';

const payload = await getPayload({ config });
const ctx = { disableRevalidate: true };

const lexical = (text: string) => ({
  root: {
    type: 'root',
    version: 1,
    direction: 'ltr',
    format: '',
    indent: 0,
    children: [
      {
        type: 'paragraph',
        version: 1,
        direction: 'ltr',
        format: '',
        indent: 0,
        textFormat: 0,
        textStyle: '',
        children: [{ type: 'text', version: 1, text, format: 0, detail: 0, mode: 'normal', style: '' }],
      },
    ],
  },
});

// a show 30 days ahead, at noon UTC like the admin's date picker
const inDays = (n: number) => {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + n);
  d.setUTCHours(12, 0, 0, 0);
  return d.toISOString();
};

const file = path.join(process.cwd(), 'public/images/az-egerfogo-1.jpg');
const poster = await payload.create({
  collection: 'media',
  data: { alt: 'E2E plakát' },
  file: {
    data: await readFile(file),
    mimetype: 'image/jpeg',
    name: 'e2e-poster.jpg',
    size: (await readFile(file)).length,
  },
  context: ctx,
});

// two sections side by side, rows 1–4 front to back, seats 1–10 from the aisle outwards
const sections = [
  { id: 'bal', name: 'Bal oldal', level: 'floor' },
  { id: 'jobb', name: 'Jobb oldal', level: 'floor' },
];
const seats = sections.flatMap((s, side) =>
  [1, 2, 3, 4].flatMap((row) =>
    [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => ({
      id: `${s.id}-${row}-${n}`,
      section: s.id,
      row: String(row),
      seat: String(n),
      x: side === 0 ? 290 - n * 26 : 330 + n * 26,
      y: 100 + row * 40,
    })),
  ),
);
const seatMap = {
  version: 1,
  width: 620,
  height: 300,
  seatSize: 22,
  sections,
  seats,
  labels: [],
  shapes: [{ kind: 'stage', label: 'Színpad', x: 110, y: 20, w: 400, h: 40 }],
};

const venue = await payload.create({
  collection: 'venues',
  data: { name: 'E2E Színház', address: { postalCode: '1000', city: 'Budapest', street: 'Teszt u. 1.' }, seatMap },
  context: ctx,
});

const production = async (title: string) =>
  payload.create({
    collection: 'productions',
    data: {
      title,
      slug: title
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, '-'),
      _status: 'published',
      byline: 'E2E szerző',
      summary: `${title}: tesztelőadás.`,
      poster: poster.id,
      detailPage: true,
      longDescription: lexical(`${title}: a végponttól végpontig tartó tesztek előadása.`),
      castLabel: 'Szereposztás',
    } as never,
    draft: false,
    context: ctx,
  });

type Booking = Record<string, unknown>;
const show = async (productionId: number, day: number, booking: Booking) =>
  payload.create({
    collection: 'shows',
    data: {
      production: productionId,
      date: inDays(day),
      time: '19:00',
      venue: venue.id,
      bookingMode: 'internal',
      booking: { open: true, maxPerBooking: 10, ...booking },
    } as never,
    context: ctx,
  });

const general = await show((await production('E2E Szabad ülés')).id, 30, {
  seating: 'general',
  price: 4000,
  seats: 60,
});
const pairA = await show((await production('E2E Páros A')).id, 31, { seating: 'general', price: 3000, seats: 40 });
const pairB = await show((await production('E2E Páros B')).id, 32, { seating: 'general', price: 3000, seats: 40 });
const seated = await show((await production('E2E Számozott')).id, 33, {
  seating: 'seated',
  price: 5900,
  priceCategories: [
    { name: 'A', price: 5900, color: 'green', areas: [{ sections: ['bal', 'jobb'], rows: '1-2' }] },
    { name: 'B', price: 4900, color: 'blue', areas: [{ sections: ['bal', 'jobb'], rows: '3' }] },
    { name: 'C', price: 3900, color: 'yellow', areas: [{ sections: ['bal', 'jobb'], rows: '4' }] },
  ],
});
const free = await show((await production('E2E Ingyenes')).id, 34, { seating: 'seated', price: 0 });

await payload.create({
  collection: 'coupons',
  data: {
    label: 'Csoportos (10 jegytől)',
    value: { type: 'percent', amount: 10 },
    scope: { kinds: ['show'], shows: [general.id] },
    conditions: [{ blockType: 'minQuantity', count: 10 }],
    trigger: 'automatic',
  },
});
await payload.create({
  collection: 'coupons',
  data: {
    label: 'Két előadás',
    value: { type: 'percent', amount: 10 },
    scope: { kinds: ['show'], shows: [pairA.id, pairB.id] },
    conditions: [{ blockType: 'minItems', count: 2 }],
    trigger: 'automatic',
  },
});

const codes = { general, pairA, pairB, seated, free };
await writeFile(
  path.join(process.cwd(), 'e2e/.data.json'),
  JSON.stringify(Object.fromEntries(Object.entries(codes).map(([k, s]) => [k, { id: s.id, code: s.code }])), null, 2),
);
payload.logger.info('e2e seed: done');
process.exit(0);

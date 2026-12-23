/** Productions (the repertoire), their shows, and the legal pages. */
import { randomBytes } from 'node:crypto';

import { type CollectionConfig, type PayloadRequest, slugField, ValidationError } from 'payload';

import { forgetShowSeats } from '@/lib/applications/seats';
import { billingSettings } from '@/lib/payments/settings';
import { placeShow, releaseShow } from '@/lib/rooms/show-rooms';
import { CATEGORY_COLORS } from '@/lib/seating/categories';
import { slugify } from '@/lib/slugify';
import { validYoutubeLink } from '@/lib/youtube';
import {
  contentAccess,
  draftContentAccess,
  isAdmin,
  isStaffOrAdmin,
  isStaffOrAdminField,
  publishedOrStaff,
} from '../access';
import { date, fullRichText, image, importId, paragraphsRichText, relationship, text, textarea, time } from '../fields';
import { previewPath } from '../preview';
import { collectionRevalidation } from '../revalidate';
import { notifyField, notifyFromForm } from './placement';
import { freezeSeating } from './show-seating';

const slug = () =>
  slugField({
    useAsSlug: 'title',
    slugify: ({ valueToSlugify }) => (typeof valueToSlugify === 'string' ? slugify(valueToSlugify) : undefined),
    position: 'sidebar',
    overrides: (row) => {
      for (const f of row.fields) {
        if ('name' in f && f.name === 'slug') {
          f.label = 'URL-azonosító';
          f.admin = {
            ...f.admin,
            description: 'A címből készül automatikusan; átírható. Pl. az-ordog → /repertoar/az-ordog',
          };
        }
      }
      return row;
    },
  });

export const Productions: CollectionConfig = {
  slug: 'productions',
  labels: { singular: 'Előadás (darab)', plural: 'Repertoár' },
  access: draftContentAccess,
  admin: {
    useAsTitle: 'title',
    defaultColumns: ['title', 'group', 'byline', '_status', 'updatedAt'],
    description: 'A darabok. Az időpontokat az „Előadások” között adhatod meg (Napi munka).',
    livePreview: { url: ({ data }) => (data?.detailPage && data.slug ? previewPath(`/repertoar/${data.slug}`) : null) },
    preview: (data) => (data?.slug ? previewPath(`/repertoar/${data.slug as string}`) : null),
  },
  defaultSort: 'order',
  versions: { drafts: { autosave: { interval: 500 } }, maxPerDoc: 30 },
  hooks: collectionRevalidation('productions'),
  fields: [
    {
      type: 'tabs',
      tabs: [
        {
          label: 'Alapadatok',
          fields: [
            text('title', 'Cím', { required: true }),
            {
              type: 'row',
              fields: [
                {
                  name: 'group',
                  label: 'Csoport',
                  type: 'select',
                  required: true,
                  defaultValue: 'company',
                  options: [
                    { label: 'Nagyszínpadi produkció', value: 'company' },
                    { label: 'Hallgatói előadás', value: 'students' },
                  ],
                },
                {
                  name: 'subgroup',
                  label: 'Alcsoport',
                  type: 'select',
                  required: true,
                  defaultValue: 'own',
                  options: [
                    { label: 'Klasszikus', value: 'classics' },
                    { label: 'Saját készítésű', value: 'own' },
                  ],
                  admin: { condition: (_, s) => s?.group === 'students' },
                },
                text('genre', 'Műfaj', { description: 'Pl. „Dráma”' }),
              ],
            },
            text('byline', 'Szerző / alcím', {
              required: true,
              description: 'A műfaj mellett és az időpontsorokban jelenik meg: a szerző, vagy pl. „Hallgatói előadás”.',
            }),
            textarea('summary', 'Rövid leírás', { required: true, description: 'A repertoár kártyáján.' }),
            image('poster', 'Plakát', { required: true }),
            textarea('note', 'Megjegyzés', { description: 'Rövid kiegészítés a kártya alján (nem kötelező).' }),
            {
              name: 'detailPage',
              label: 'Saját aloldala van',
              type: 'checkbox',
              admin: {
                description:
                  'Bekapcsolva a „Bővebben” a /repertoar/… oldalra visz; kikapcsolva felugró ablakban mutatja a leírást.',
              },
            },
          ],
        },
        {
          label: 'Leírás és aloldal',
          fields: [
            text('tagline', 'Mottó', { description: 'Egy soros felvezetés a cím alatt az aloldalon.' }),
            text('descriptionHeading', 'Leírás címe', {
              description: 'Az aloldalon a leírás fölötti cím, pl. a történet első mondata.',
            }),
            {
              name: 'longDescription',
              label: 'Hosszú leírás',
              type: 'richText',
              editor: paragraphsRichText,
              required: true,
              admin: {
                description: 'Bekezdésekre bontva. A „…” idézőjelek közé írt bekezdés kiemelt idézetként jelenik meg.',
              },
            },
            {
              name: 'highlights',
              label: 'Miért gyere el? (pontok)',
              labels: { singular: 'Pont', plural: 'Pontok' },
              type: 'array',
              fields: [text('title', 'Cím', { required: true }), textarea('text', 'Szöveg', { required: true })],
            },
            {
              name: 'audienceQuotes',
              label: 'Nézői vélemények',
              labels: { singular: 'Vélemény', plural: 'Vélemények' },
              type: 'array',
              fields: [textarea('text', 'Idézet', { required: true }), text('author', 'Név')],
            },
            {
              name: 'videoUrl',
              label: 'YouTube videó',
              type: 'text',
              admin: {
                description:
                  'A videó YouTube-címe, ahogy a böngésző vagy a Megosztás gomb adja (rendes videó vagy Short). A Short álló lejátszóban jelenik meg.',
              },
              validate: validYoutubeLink,
            },
            {
              name: 'gallery',
              label: 'Galéria',
              type: 'upload',
              relationTo: 'media',
              hasMany: true,
              admin: { description: 'Képek az előadásból.' },
            },
            image('heroImage', 'Fejléckép', {
              description: 'Az aloldal tetején. Ha üres, a galéria első képe, végül a plakát.',
            }),
            image('heroVideo', 'Fejléc háttérvideó', {
              description: 'Néma, ismétlődő videó a fejlécben (a fejléckép az állókép).',
            }),
            {
              name: 'inviteVideo',
              label: 'Személyes meghívó videó',
              type: 'group',
              admin: {
                description:
                  'Hangos videó, pl. a rendező ajánlója: feltöltve (négyzetes, borítóképpel) vagy YouTube-ról. Ha YouTube-cím is van, az jelenik meg.',
              },
              fields: [
                {
                  name: 'youtubeUrl',
                  label: 'YouTube-videó',
                  type: 'text',
                  admin: {
                    description:
                      'A videó YouTube-címe (rendes videó vagy Short). Ehhez nem kell feltöltés és borítókép.',
                  },
                  validate: validYoutubeLink,
                },
                image('video', 'Feltöltött videó'),
                text('title', 'Cím'),
                image('poster', 'Borítókép (a feltöltött videóhoz)'),
              ],
            },
          ],
        },
        {
          label: 'Alkotók',
          fields: [
            {
              name: 'credits',
              label: 'Alkotók',
              labels: { singular: 'Alkotó', plural: 'Alkotók' },
              type: 'array',
              fields: [
                {
                  type: 'row',
                  fields: [
                    text('label', 'Szerep', { required: true, description: 'Pl. „Rendező”' }),
                    text('name', 'Név', { required: true }),
                  ],
                },
              ],
            },
            text('castLabel', 'A szereposztás címe', {
              required: true,
              description: 'Pl. „Szereposztás” vagy „Szereplők”',
            }),
            {
              name: 'cast',
              label: 'Szereposztás',
              labels: { singular: 'Szerep', plural: 'Szerepek' },
              type: 'array',
              fields: [
                {
                  type: 'row',
                  fields: [text('role', 'Szerep'), text('roleNote', 'Megjegyzés a szerephez')],
                },
                {
                  name: 'names',
                  label: 'Név / nevek',
                  type: 'text',
                  hasMany: true,
                  required: true,
                  admin: { description: 'Kettős szereposztásnál mindkét nevet add meg (Enter a nevek között).' },
                },
              ],
            },
          ],
        },
        {
          // not shown on the public site; for the room calendar and the student area
          label: 'Próbák',
          description:
            'A próbák és vizsgák a Teremnaptárban kezelhetők; a megadott csoportok hallgatói látják őket a fiókjukban.',
          fields: [
            {
              ...relationship('courseGroups', 'Játszó csoportok', 'courseGroups', {
                hasMany: true,
                description: 'Ezek a csoportok játsszák: a hallgatóik látják a próbákat, és gyakorolhatnak hozzá.',
              }),
              access: { read: isStaffOrAdminField },
            },
            {
              name: 'sessions',
              label: 'Alkalmak',
              type: 'join',
              collection: 'sessions',
              on: 'production',
              defaultSort: 'start',
              access: { read: isStaffOrAdminField },
              admin: { defaultColumns: ['displayTitle', 'kind', 'start', 'locationType', 'status'] },
            },
          ],
        },
      ],
    },
    {
      name: 'order',
      label: 'Sorrend',
      type: 'number',
      admin: { position: 'sidebar', description: 'A repertoárban kisebb szám kerül előrébb.' },
    },
    slug(),
    importId,
  ],
};

/** A booking field's starting value: the default from Fizetési beállítások. */
const showDefault = (key: 'price' | 'seats' | 'maxPerBooking') =>
  // Payload awaits it, though its type says otherwise
  (async ({ req }: { req: PayloadRequest }) =>
    (await billingSettings(req.payload)).showDefaults[key]) as unknown as (args: { req: PayloadRequest }) => number;

/** With Saját foglalás, the price and the seats are required (the defaults are filled in). */
const requiredWhenInternal = (value: unknown, { data }: { data: unknown }) =>
  (data as { bookingMode?: string })?.bookingMode !== 'internal' || typeof value === 'number' || 'Kötelező.';

export const Shows: CollectionConfig = {
  slug: 'shows',
  labels: { singular: 'Előadás-időpont', plural: 'Előadások' },
  access: contentAccess,
  admin: {
    useAsTitle: 'title',
    defaultColumns: ['date', 'time', 'production', 'venue', 'label', 'status', 'tickets'],
    description:
      'Az előadások időpontjai. Elöl a legkésőbbi; a múltbeli időpontok másnap automatikusan eltűnnek az oldalról. A Facebook-eseményekből a „Szinkronizálás a Facebookról” gombbal jönnek.',
    components: { beforeListTable: ['@/payload/admin/FacebookSync#FacebookSync'] },
  },
  defaultSort: '-date',
  hooks: {
    ...collectionRevalidation('shows'),
    beforeOperation: [notifyFromForm],
    beforeValidate: [
      // saved without the admin form (the form fills them when Saját foglalás is chosen): the defaults
      async ({ data, originalDoc, req }) => {
        if (!data || (data.bookingMode ?? originalDoc?.bookingMode) !== 'internal') return data;
        const defaults = (await billingSettings(req.payload)).showDefaults;
        const booking = { ...originalDoc?.booking, ...data.booking };
        data.booking = { ...booking, price: booking.price ?? defaults.price, seats: booking.seats ?? defaults.seats };
        return data;
      },
    ],
    beforeDelete: [async ({ id, req }) => forgetShowSeats(req, Number(id))],
    beforeChange: [
      async ({ data, originalDoc, req }) => {
        if (data.bookingMode !== 'internal') return data;
        data.code = originalDoc?.code || data.code || randomBytes(6).toString('base64url');
        const id = data.production ?? originalDoc?.production;
        const production = id
          ? await req.payload
              .findByID({ collection: 'productions', id, depth: 0, draft: true, req, select: { detailPage: true } })
              .catch(() => null)
          : null;
        await freezeSeating(req, data, originalDoc);
        if (!production?.detailPage)
          throw new ValidationError({
            errors: [
              {
                path: 'bookingMode',
                message:
                  'Saját foglaláshoz az előadásnak saját aloldala kell legyen (az előadás „Saját aloldala van”).',
              },
            ],
            req,
          });
        return data;
      },
    ],
    afterChange: [
      // at our own venue: its session takes every room (lib/rooms/show-rooms.ts)
      async ({ doc, previousDoc, operation, req }) => {
        const note = await placeShow(req, doc, operation === 'update' ? previousDoc : undefined);
        return note ? { ...doc, roomNote: note } : doc;
      },
      ...(collectionRevalidation('shows').afterChange ?? []),
    ],
    afterDelete: [
      async ({ doc, req }) => releaseShow(req, doc.id),
      ...(collectionRevalidation('shows').afterDelete ?? []),
    ],
  },
  fields: [
    {
      // the Facebook event it comes from (lib/facebook/sync): its date, time, venue, ticket follow it
      name: 'facebookEventId',
      label: 'Facebook-esemény',
      type: 'text',
      unique: true,
      index: true,
      hooks: { beforeDuplicate: [() => null] },
      admin: { position: 'sidebar', readOnly: true, description: 'A szinkron tölti ki.' },
    },
    {
      // not on the site / not bookable yet: a banner at the top of the form, a badge in the list
      name: 'status',
      label: 'Állapot',
      type: 'ui',
      admin: {
        components: {
          Field: '@/payload/admin/ShowStatus#ShowStatusBanner',
          Cell: '@/payload/admin/ShowStatus#ShowStatusCell',
        },
      },
    },
    {
      name: 'hidden',
      label: 'Elrejtve',
      type: 'checkbox',
      defaultValue: false,
      index: true,
      // a copy (Duplikálás) is saved at once, at the original's date: hidden (off the site, taking no
      // rooms) until its date is set and this is unticked
      hooks: { beforeDuplicate: [() => true] },
      admin: {
        position: 'sidebar',
        description:
          'Nem jelenik meg az oldalon. A szinkron kapcsolja be, ha az esemény a Facebookon elmarad vagy törölték. A duplikált időpont elrejtve jön létre: állítsd be a dátumát, és kapcsold ki.',
      },
    },
    relationship('production', 'Előadás', 'productions', { required: true }),
    { type: 'row', fields: [date('date', 'Dátum', { required: true }), time('time', 'Kezdés', { required: true })] },
    relationship('venue', 'Helyszín', 'venues', { required: true }),
    {
      ...text('label', 'Címke'),
      admin: {
        description: 'Nem kötelező, pl. „Nyilvános főpróba”.',
        components: { Cell: '@/payload/admin/ShowCells#LabelCell' },
      },
    },
    {
      // the list's Jegyek column (seats taken / all → the ticket list); nothing in the form
      name: 'tickets',
      label: 'Jegyek',
      type: 'ui',
      admin: { components: { Cell: '@/payload/admin/ShowCells#TicketsCell' } },
    },
    {
      name: 'bookingMode',
      label: 'Jegyfoglalás',
      type: 'select',
      required: true,
      defaultValue: 'external',
      options: [
        { label: 'Külső link (pl. Tixa)', value: 'external' },
        { label: 'Saját foglalás a weboldalon', value: 'internal' },
      ],
      admin: {
        description:
          'Saját foglalásnál a nézők a weboldalon foglalnak (ingyenes regisztráció vagy jegyvásárlás); ehhez az előadásnak saját aloldala kell legyen.',
      },
    },
    {
      type: 'row',
      admin: { condition: (_, s) => s?.bookingMode !== 'internal' },
      fields: [
        text('ticketUrl', 'Jegyvásárlás (link)', { description: 'Pl. a Tixa-oldal.' }),
        text('registrationUrl', 'Regisztráció (link)', {
          description: 'Ingyenes, regisztrációs előadásnál a jegy helyett.',
        }),
      ],
    },
    {
      name: 'soldOut',
      label: 'Teltház',
      type: 'checkbox',
      defaultValue: false,
      admin: {
        condition: (_, siblingData) => siblingData?.bookingMode !== 'internal',
        description:
          'Elfogyott a jegy: az időpont szürkén, „Teltház” jelzéssel marad a listában, és kikerül a kiemelt előadások közül. Saját foglalásnál ez magától történik, amikor elfogynak a helyek.',
      },
    },
    {
      name: 'booking',
      label: 'Saját foglalás',
      type: 'group',
      admin: { condition: (_, s) => s?.bookingMode === 'internal' },
      fields: [
        {
          name: 'defaults',
          type: 'ui',
          admin: { components: { Field: '@/payload/admin/BookingDefaults#BookingDefaults' } },
        },
        {
          name: 'seating',
          label: 'Ültetés',
          type: 'select',
          required: true,
          defaultValue: 'general',
          options: [
            { label: 'Szabad helyfoglalás (csak a jegyek száma)', value: 'general' },
            { label: 'Számozott helyek (a helyszín nézőteréről)', value: 'seated' },
          ],
          admin: {
            description:
              'Számozott helyeknél a néző a nézőtér rajzán választ széket; ehhez a helyszínnek legyen nézőtere. Az időpont mentéskor átveszi a helyszín nézőterét, amíg nincs eladott jegye (a helyszín későbbi módosítása az időpont újramentésével jön át); az első eladott jegy után a sajátját tartja. Ha már van foglalás, az ültetés módja nem változtatható.',
          },
        },
        {
          type: 'row',
          fields: [
            {
              name: 'price',
              label: 'Jegyár (Ft)',
              type: 'number',
              min: 0,
              defaultValue: showDefault('price'),
              validate: requiredWhenInternal,
              admin: {
                description:
                  'Az alapár a Fizetési beállításokból. 0: ingyenes, regisztrációval. Árkategóriáknál: a kategóriába nem tartozó székek ára.',
              },
            },
            {
              name: 'seats',
              label: 'Férőhely',
              type: 'number',
              min: 1,
              defaultValue: showDefault('seats'),
              validate: requiredWhenInternal,
              admin: {
                description:
                  'Az alapérték a Fizetési beállításokból. Számozott helyeknél automatikus: a nézőtér székei, a zárolt nélkül.',
                condition: (_, s) => s?.seating !== 'seated',
              },
            },
            {
              name: 'maxPerBooking',
              label: 'Jegy foglalásonként legfeljebb',
              type: 'number',
              min: 1,
              defaultValue: showDefault('maxPerBooking'),
              validate: requiredWhenInternal,
              admin: {
                description:
                  'Az alapérték a Fizetési beállításokból. Nagyobb csoportnak emeld meg; a fizetésig ennyi helyet tartunk egy vásárlónak.',
              },
            },
          ],
        },
        {
          name: 'open',
          label: 'Foglalható',
          type: 'checkbox',
          // a new date isn't on sale until staff say so (after checking price, seats, seating)
          defaultValue: false,
          admin: {
            description:
              'Bekapcsolva nyílik meg a jegyvásárlás (új időpontnál szándékosan kell bekapcsolni). Kikapcsolva a foglalás szünetel: az időpont látszik, a gomb nem.',
          },
        },
        {
          // the venue's seat map, frozen at the first ticket (lib/applications/seats.ts)
          name: 'seatMap',
          type: 'json',
          admin: { hidden: true },
        },
        {
          // seats not for sale: technical desk, camera, the house's own guests
          name: 'blocked',
          label: 'Zárolt helyek',
          labels: { singular: 'Zárolás', plural: 'Zárolások' },
          type: 'array',
          admin: {
            condition: (_, s) => s?.seating === 'seated',
            description: 'Az előadás Jegyek oldalán, a nézőtér rajzán állítható (székekre kattintva).',
          },
          fields: [
            { name: 'seats', label: 'Székek', type: 'json', required: true },
            { name: 'note', label: 'Megjegyzés', type: 'text' },
          ],
        },
        {
          // applied to the show's seat map on save (payload/collections/show-seating.ts, lib/seating/categories)
          name: 'priceCategories',
          label: 'Árkategóriák',
          labels: { singular: 'Árkategória', plural: 'Árkategóriák' },
          type: 'array',
          admin: {
            condition: (_, s) => s?.seating === 'seated',
            description:
              'Számozott helyeknél a székek ára területenként, pl. „A”: a földszint 1–6. sora és az erkély 1–2. sora. A kategóriába nem tartozó székek a fenti jegyárat kapják. Mentéskor ellenőrizzük, hogy minden kategóriának van széke, és egy szék sem tartozik kettőbe. A már foglalt székek nem kerülhetnek másik kategóriába, de a kategória ára módosítható: az új ár a még ki nem fizetett rendelésekre is vonatkozik, a kifizetettekre nem.',
          },
          fields: [
            {
              type: 'row',
              fields: [
                {
                  name: 'name',
                  label: 'Név',
                  type: 'text',
                  required: true,
                  admin: { width: '40%', placeholder: 'pl. A' },
                },
                {
                  name: 'price',
                  label: 'Jegyár (Ft)',
                  type: 'number',
                  min: 0,
                  required: true,
                  admin: { width: '30%' },
                },
                {
                  name: 'color',
                  label: 'Szín',
                  type: 'select',
                  options: Object.entries(CATEGORY_COLORS).map(([value, c]) => ({ value, label: c.label })),
                  admin: { width: '30%', description: 'Üresen: a sorrend szerint.' },
                },
              ],
            },
            {
              name: 'areas',
              label: 'Hol',
              labels: { singular: 'Terület', plural: 'Területek' },
              type: 'array',
              minRows: 1,
              required: true,
              fields: [
                {
                  type: 'row',
                  fields: [
                    {
                      name: 'sections',
                      label: 'Részek',
                      type: 'json',
                      admin: { width: '65%', components: { Field: '@/payload/admin/SectionPicker#SectionPicker' } },
                    },
                    {
                      name: 'rows',
                      label: 'Sorok',
                      type: 'text',
                      admin: {
                        width: '35%',
                        placeholder: 'pl. 1-6',
                        description: 'Pl. „1-6” vagy „1-6, 9”. Üresen: minden sor.',
                      },
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    },
    // the date's public code: its booking link (/fizetes?eloadas=…), not the sequential id
    {
      name: 'code',
      type: 'text',
      unique: true,
      index: true,
      admin: { hidden: true },
      hooks: { beforeDuplicate: [() => null] },
    },
    {
      name: 'info',
      label: 'Tudnivalók',
      labels: { singular: 'Sor', plural: 'Sorok' },
      type: 'array',
      admin: { description: 'Gyakorlati információk a nézőknek, soronként.' },
      fields: [{ name: 'text', label: 'Szöveg', type: 'textarea', required: true, admin: { rows: 2 } }],
    },
    {
      // "Az ördög — 2026. 10. 03. 18:00", for the admin list and relationship pickers
      name: 'title',
      label: 'Előadás és időpont',
      type: 'text',
      admin: { hidden: true },
      hooks: {
        beforeChange: [
          async ({ siblingData, req }) => {
            const id = siblingData.production;
            const production = id
              ? await req.payload
                  .findByID({ collection: 'productions', id, depth: 0, draft: true, req, select: { title: true } })
                  .catch(() => null)
              : null;
            const day =
              typeof siblingData.date === 'string' ? `${siblingData.date.slice(0, 10).replaceAll('-', '. ')}.` : '';
            return [production?.title, `${day} ${siblingData.time ?? ''}`.trim()].filter(Boolean).join(' — ');
          },
        ],
      },
    },
    {
      name: 'roomNote',
      label: 'Teremfoglalás',
      type: 'textarea',
      admin: {
        readOnly: true,
        position: 'sidebar',
        description:
          'A saját helyszínen az előadás minden termet lefoglal; ami az útjában volt, itt látszik (a többiekkel egyeztess).',
      },
    },
    notifyField(
      'Ha az előadás a saját helyszínen diák-gyakorlást mond le: bepipálva a diák e-mailt kap a lemondásról.',
    ),
    importId,
  ],
};

export const LegalPages: CollectionConfig = {
  slug: 'legalPages',
  labels: { singular: 'Jogi dokumentum', plural: 'Jogi dokumentumok' },
  access: { read: publishedOrStaff, create: isStaffOrAdmin, update: isStaffOrAdmin, delete: isAdmin },
  admin: {
    useAsTitle: 'title',
    defaultColumns: ['title', 'slug', 'effectiveDate', '_status'],
    description:
      'Pl. az adatkezelési tájékoztató. Egy oldalon a „Jogi dokumentum” blokkal jelenik meg. Törölni csak adminisztrátor tud.',
  },
  defaultSort: 'title',
  versions: { drafts: true, maxPerDoc: 30 },
  hooks: collectionRevalidation('legalPages'),
  fields: [
    text('title', 'Cím', { required: true }),
    date('effectiveDate', 'Hatályos', { description: 'A hatályba lépés napja.' }),
    {
      name: 'body',
      label: 'Szöveg',
      type: 'richText',
      editor: fullRichText,
      required: true,
      admin: { description: 'A „Címsor 2” fejezetek bekerülnek a tartalomjegyzékbe.' },
    },
    slug(),
    importId,
  ],
};

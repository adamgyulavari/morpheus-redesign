/**
 * The smaller collections: people, venues, programmes, courses and dated events.
 * Fields follow lib/types.ts; lib/data.ts maps the documents back to those types.
 */
import type { CollectionConfig } from 'payload';

import { seatMapProblems } from '@/lib/seating';
import { venueLabel } from '@/lib/venues';

import { contentAccess } from '../access';
import { date, emphasised, eyebrow, image, importId, link, paragraphs, text, textarea, time } from '../fields';
import { collectionRevalidation } from '../revalidate';

export const Venues: CollectionConfig = {
  slug: 'venues',
  labels: { singular: 'Helyszín', plural: 'Helyszínek' },
  access: contentAccess,
  admin: {
    useAsTitle: 'title',
    defaultColumns: ['title', 'shortName'],
    description: 'Ahol az előadásokat tartjuk.',
  },
  defaultSort: 'title',
  hooks: {
    ...collectionRevalidation('venues'),
    beforeChange: [
      // the admin's (and the pickers') title: as the lists show it
      ({ data, originalDoc }) => {
        if (data)
          data.title = venueLabel({ ...originalDoc, ...data, address: { ...originalDoc?.address, ...data.address } });
        return data;
      },
    ],
  },
  fields: [
    text('name', 'Név', {
      description:
        'A terem vagy intézmény neve, pl. „Pomázi Művelődési Ház és Könyvtár”. Üresen a cím látszik helyette (pl. a saját termeinknél).',
    }),
    {
      name: 'address',
      label: 'Cím',
      type: 'group',
      fields: [
        {
          type: 'row',
          fields: [
            { ...text('postalCode', 'Irányítószám'), admin: { width: '25%' } },
            { ...text('city', 'Település', { required: true }), admin: { width: '75%' } },
          ],
        },
        text('street', 'Utca, házszám', { description: 'Pl. „Huszár u. 3.”' }),
      ],
    },
    text('shortName', 'Rövid név', {
      description:
        'Ahol kevés a hely (a nyitóoldal kiemelt előadásai, a fiók jegyei), pl. „Frankel Leó út 6.”. Üresen a név.',
    }),
    {
      // set from the fields above (beforeChange)
      name: 'title',
      type: 'text',
      admin: { hidden: true },
    },
    {
      // lib/seating's format; a seated show freezes its own copy (Saját foglalás → Ültetés)
      name: 'seatMap',
      label: 'Nézőtér (ülésrend)',
      type: 'json',
      validate: (value: unknown) => {
        if (value == null) return true;
        const problems = seatMapProblems(value);
        return problems.length ? problems.slice(0, 5).join(' ') : true;
      },
      admin: {
        description:
          'Számozott helyes előadásokhoz. Ha van, az előadás-időpontnál választható az „Ültetés: számozott helyek”. A módosítást a még jegy nélküli időpontok akkor veszik át, amikor újra mented őket; a már eladott jegyű időpontok a saját nézőterüket tartják.',
      },
    },
    importId,
  ],
};

export const Reviews: CollectionConfig = {
  slug: 'reviews',
  labels: { singular: 'Vélemény', plural: 'Vélemények' },
  access: contentAccess,
  admin: {
    useAsTitle: 'name',
    defaultColumns: ['name', 'label', 'order'],
    description: 'Hallgatói vélemények a csúszkában.',
  },
  defaultSort: 'order',
  hooks: collectionRevalidation('reviews'),
  fields: [
    {
      type: 'row',
      fields: [
        text('name', 'Név', { required: true }),
        text('label', 'Címke', { required: true, description: 'Pl. „Morpheus-hallgató”' }),
      ],
    },
    textarea('quote', 'Kiemelt idézet', {
      required: true,
      description: 'A kártyán megjelenő rövid idézet, „idézőjelekkel”.',
    }),
    paragraphs('fullText', 'Teljes vélemény', {
      required: true,
      description: 'A „Tovább olvasom” ablakban jelenik meg.',
    }),
    image('photo', 'Portré', { description: 'Nem kötelező; nélküle helykitöltő jelenik meg.' }),
    {
      name: 'order',
      label: 'Sorrend',
      type: 'number',
      admin: { position: 'sidebar', description: 'Kisebb szám előrébb kerül.' },
    },
    importId,
  ],
};

export const Instructors: CollectionConfig = {
  slug: 'instructors',
  labels: { singular: 'Oktató', plural: 'Oktatók' },
  access: contentAccess,
  admin: {
    useAsTitle: 'name',
    defaultColumns: ['name', 'role', 'order'],
    description: 'Az oktatók az Oktatóink oldalon és a nyitóoldalon.',
  },
  defaultSort: 'order',
  hooks: collectionRevalidation('instructors'),
  fields: [
    {
      type: 'row',
      fields: [
        text('name', 'Név', { required: true }),
        text('role', 'Szerep', { required: true, description: 'Pl. „Színészmesterség oktató”' }),
      ],
    },
    paragraphs('bio', 'Bemutatkozás', { required: true }),
    image('photo', 'Fotó', { required: true }),
    {
      name: 'order',
      label: 'Sorrend',
      type: 'number',
      required: true,
      admin: { position: 'sidebar', description: 'Kisebb szám előrébb kerül.' },
    },
    importId,
  ],
};

export const ContactPeople: CollectionConfig = {
  slug: 'contactPeople',
  labels: { singular: 'Kapcsolattartó', plural: 'Kapcsolattartók' },
  access: contentAccess,
  admin: {
    useAsTitle: 'name',
    defaultColumns: ['name', 'role', 'phone'],
    description: 'A Kapcsolat oldalon és a bio oldalon megjelenő személyek.',
  },
  defaultSort: 'order',
  hooks: collectionRevalidation('contactPeople'),
  fields: [
    { type: 'row', fields: [text('name', 'Név', { required: true }), text('role', 'Szerep', { required: true })] },
    text('phone', 'Telefonszám', { required: true, description: 'Nemzetközi formában, szóközök nélkül: +36304639129' }),
    image('photo', 'Fotó'),
    { name: 'order', label: 'Sorrend', type: 'number', admin: { position: 'sidebar' } },
    importId,
  ],
};

export const TeamBuildingProgrammes: CollectionConfig = {
  slug: 'teamBuildingProgrammes',
  labels: { singular: 'Csapatépítő program', plural: 'Csapatépítő programok' },
  access: contentAccess,
  admin: {
    useAsTitle: 'name',
    defaultColumns: ['name', 'duration', 'order'],
    description: 'A Csapatépítő oldalon felsorolt programok.',
  },
  defaultSort: 'order',
  hooks: collectionRevalidation('teamBuildingProgrammes'),
  fields: [
    text('name', 'Név', { required: true }),
    {
      type: 'row',
      fields: [text('duration', 'Időkeret', { required: true }), text('venue', 'Helyszín', { required: true })],
    },
    paragraphs('description', 'Leírás', { required: true }),
    { name: 'order', label: 'Sorrend', type: 'number', admin: { position: 'sidebar' } },
    importId,
  ],
};

export const Courses: CollectionConfig = {
  slug: 'courses',
  labels: { singular: 'Kurzus', plural: 'Kurzusok' },
  access: contentAccess,
  admin: {
    useAsTitle: 'title',
    defaultColumns: ['title', 'rhythm', 'length'],
    description:
      'A kurzusok adatai, induló csoportjai és árai. Az oldalak ezekből építik a kártyákat, időpontokat és árakat.',
  },
  defaultSort: 'title',
  hooks: collectionRevalidation('courses'),
  fields: [
    {
      type: 'tabs',
      tabs: [
        {
          label: 'Alapadatok',
          fields: [
            {
              type: 'row',
              fields: [
                text('title', 'Név', { required: true }),
                text('slug', 'Azonosító', { required: true, description: 'Ékezet nélkül, pl. kezdo-kurzus' }),
              ],
            },
            {
              type: 'row',
              fields: [
                text('url', 'Kurzus oldala', { required: true, description: 'Pl. /kezdo-kurzus' }),
                text('signupUrl', 'Jelentkezési link', {
                  required: true,
                  description: 'Csak „Külső link” módban használjuk.',
                }),
              ],
            },
            {
              type: 'row',
              fields: [
                text('rhythm', 'Ritmus', { required: true, description: 'Pl. „heti 1×2 óra”' }),
                text('length', 'Hossz', { required: true, description: 'Pl. „20 alkalom (+2)”' }),
              ],
            },
            {
              name: 'signupMode',
              label: 'Jelentkezés módja',
              type: 'select',
              required: true,
              defaultValue: 'external',
              options: [
                { label: 'Külső link (Jelentkezési link)', value: 'external' },
                { label: 'Kezdő: jelentkezés a csoportokra', value: 'beginner' },
                { label: 'Szakmai: pályázat (űrlap)', value: 'professional' },
              ],
              admin: {
                description:
                  'Kezdőnél az oldal a kurzushoz tartozó, jelentkezésre nyitott csoportokat mutatja (Csoportok → Jelentkezés a weboldalon).',
              },
            },
            {
              name: 'openWithoutGroup',
              label: 'Jelentkezés csoport nélkül is',
              type: 'checkbox',
              defaultValue: false,
              admin: {
                condition: (_, s) => s?.signupMode === 'beginner' || s?.signupMode === 'professional',
                description:
                  'Akkor is lehet jelentkezni, ha nincs nyitott csoport (vagy egyik sem jó a jelentkezőnek). A csoportba a Jelentkezések oldalon helyezed.',
              },
            },
            text('admission', 'Felvétel', {
              required: true,
              description: 'Pl. „előzetes tapasztalat nélkül” — a Képzések összehasonlításban.',
            }),
            {
              name: 'card',
              label: 'Kártya (nyitóoldal, Képzések)',
              type: 'group',
              fields: [
                text('badge', 'Címke', { required: true, description: 'Pl. „Kezdőknek”' }),
                textarea('text', 'Szöveg', { required: true }),
                text('ctaLabel', 'Gomb felirata', { required: true }),
              ],
            },
          ],
        },
        {
          label: 'Indulás',
          description:
            'Az induló csoportok a Csoportoknál vannak: amelyik ehhez a kurzushoz tartozik és jelentkezést fogad, megjelenik az oldalon.',
          fields: [
            {
              name: 'nextIntake',
              label: 'Következő indulás hónapja (folyamatos jelentkezésnél)',
              type: 'date',
              admin: {
                description: 'Ha nincs jelentkezésre nyitott csoport, csak a hónapot jelezzük, pl. 2026. szeptember.',
                date: { pickerAppearance: 'monthOnly', displayFormat: 'yyyy. MMMM' },
              },
            },
          ],
        },
        {
          label: 'Árak',
          fields: [
            {
              name: 'prices',
              label: 'Árak',
              labels: { singular: 'Ár', plural: 'Árak' },
              type: 'array',
              required: true,
              fields: [
                {
                  type: 'row',
                  fields: [
                    text('label', 'Megnevezés', { required: true }),
                    { name: 'amount', label: 'Összeg (Ft)', type: 'number', required: true },
                  ],
                },
                {
                  type: 'row',
                  fields: [
                    text('per', 'Időszak', { description: 'Ismétlődő díjnál, pl. „hó” → „45 000 Ft / hó”.' }),
                    text('note', 'Megjegyzés', { description: 'Pl. „2 × 80 000 Ft”' }),
                  ],
                },
                { name: 'highlighted', label: 'Kiemelt', type: 'checkbox' },
              ],
            },
          ],
        },
      ],
    },
    importId,
  ],
};

export const Workshops: CollectionConfig = {
  slug: 'workshops',
  labels: { singular: 'Workshop / tábor', plural: 'Workshopok és táborok' },
  access: contentAccess,
  admin: {
    useAsTitle: 'title',
    defaultColumns: ['title', 'kind', 'startDate', 'endDate'],
    description: 'A közelgő workshopok kiemelve jelennek meg; a lezajlottak a „Korábbi workshopok” közé kerülnek.',
  },
  defaultSort: '-startDate',
  hooks: collectionRevalidation('workshops'),
  fields: [
    {
      type: 'row',
      fields: [
        text('kind', 'Típus', { required: true, description: '„Workshop” vagy „Tábor” — felcímként jelenik meg.' }),
        text('title', 'Cím', { required: true }),
      ],
    },
    text('subtitle', 'Alcím', { description: 'Pl. „Szigethy Norberttel”' }),
    {
      type: 'row',
      fields: [date('startDate', 'Első nap', { required: true }), date('endDate', 'Utolsó nap', { required: true })],
    },
    {
      type: 'row',
      fields: [
        time('startTime', 'Napi kezdés', { required: true }),
        time('endTime', 'Napi befejezés', { required: true }),
      ],
    },
    textarea('intro', 'Bevezető mondat'),
    textarea('summary', 'Összefoglaló', { required: true }),
    {
      name: 'leader',
      label: 'Kurzusvezető',
      type: 'group',
      fields: [text('name', 'Név'), paragraphs('bio', 'Bemutatkozás')],
    },
    textarea('closing', 'Záró mondat'),
    text('signupUrl', 'Jelentkezési link', { required: true }),
    image('image', 'Fő kép', { required: true }),
    { name: 'gallery', label: 'Galéria', type: 'upload', relationTo: 'media', hasMany: true },
    importId,
  ],
};

export const CtaBands: CollectionConfig = {
  slug: 'ctaBands',
  labels: { singular: 'Felhívás sáv', plural: 'Felhívás sávok' },
  access: contentAccess,
  admin: {
    useAsTitle: 'name',
    defaultColumns: ['name', 'heading'],
    description:
      'Újrahasznosítható „Felhívás” sávok (felcím, cím, két gomb). Az oldalak hivatkoznak rájuk, így egy helyen szerkeszthetők.',
  },
  defaultSort: 'name',
  hooks: collectionRevalidation('ctaBands'),
  fields: [
    text('name', 'Belső név', {
      required: true,
      description: 'Csak az admin felületen látszik, a sáv kiválasztásához.',
    }),
    eyebrow(),
    emphasised('heading', 'Cím', { required: true }),
    textarea('text', 'Szöveg', { required: true }),
    {
      type: 'row',
      fields: [
        link('primary', 'Fő gomb', { required: true }),
        link('secondary', 'Másodlagos gomb', { required: true }),
      ],
    },
    importId,
  ],
};

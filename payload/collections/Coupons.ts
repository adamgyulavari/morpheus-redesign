/**
 * Kedvezmények: every discount is a coupon (lib/pricing). Scope (what it discounts) + conditions
 * (when) + value (how much) + limits (dates, code, owner). Automatic ones apply by themselves when
 * their conditions hold (e.g. Morpheus hallgató on Nyitott Műhely); with a code, only when that
 * code is given. On one line the percents add up.
 */
import type { Block, CollectionConfig } from 'payload';

import { isStaffOrAdmin, ROLES } from '../access';
import { dateTime, relationship, text } from '../fields';

const count = (label: string, description: string) =>
  ({ name: 'count', label, type: 'number', required: true, min: 1, admin: { description } }) as const;

const conditionBlocks: Block[] = [
  {
    slug: 'role',
    labels: { singular: 'Szerepkör', plural: 'Szerepkör' },
    fields: [
      {
        name: 'role',
        label: 'A vásárló szerepköre',
        type: 'select',
        required: true,
        options: ROLES,
        admin: { description: 'Csak belépve: pl. Hallgató a Morpheus hallgatóinak.' },
      },
    ],
  },
  {
    slug: 'minItems',
    labels: { singular: 'Több tétel együtt', plural: 'Több tétel együtt' },
    fields: [
      count(
        'Legalább ennyi különböző tétel',
        'A hatókör tételeiből ennyi különböző van a rendelésben, pl. 2: a két kiválasztott előadás együtt.',
      ),
    ],
  },
  {
    slug: 'minQuantity',
    labels: { singular: 'Mennyiség', plural: 'Mennyiség' },
    fields: [
      count('Legalább ennyi darab', 'Csak az a tétel kap kedvezményt, amelyből legalább ennyi van, pl. 10 jegy.'),
    ],
  },
];

export const ORDER_KINDS = [
  { label: 'Nyitott Műhely', value: 'workshop' },
  { label: 'Kezdő kurzus', value: 'beginner' },
  { label: 'Előadás', value: 'show' },
  { label: 'Havidíj', value: 'monthlyFee' },
] as const;

export const Coupons: CollectionConfig = {
  slug: 'coupons',
  labels: { singular: 'Kedvezmény', plural: 'Kedvezmények' },
  access: { read: isStaffOrAdmin, create: isStaffOrAdmin, update: isStaffOrAdmin, delete: isStaffOrAdmin },
  admin: {
    useAsTitle: 'label',
    defaultColumns: ['label', 'active', 'trigger', 'value.amount', 'validUntil'],
    description:
      'Minden kedvezmény itt van. Az automatikusak maguktól érvényesek, ha a feltételeik teljesülnek; egy tételen a százalékok összeadódnak. A már leadott rendelések nem változnak.',
  },
  defaultSort: 'label',
  fields: [
    {
      type: 'row',
      fields: [
        text('label', 'Megnevezés', {
          required: true,
          description: 'Ezt látja a vásárló a fizetésnél és a számlán, pl. „Morpheus hallgató”.',
        }),
        { name: 'active', label: 'Érvényes', type: 'checkbox', defaultValue: true },
      ],
    },
    {
      name: 'value',
      label: 'Mennyi',
      type: 'group',
      fields: [
        {
          type: 'row',
          fields: [
            {
              name: 'type',
              label: 'Fajta',
              type: 'select',
              required: true,
              defaultValue: 'percent',
              options: [{ label: 'Százalék', value: 'percent' }],
            },
            { name: 'amount', label: 'Mérték', type: 'number', required: true, min: 0, max: 100 },
          ],
        },
      ],
    },
    {
      name: 'scope',
      label: 'Mire',
      type: 'group',
      fields: [
        {
          name: 'kinds',
          label: 'Fajták',
          type: 'select',
          hasMany: true,
          required: true,
          options: [...ORDER_KINDS],
        },
        relationship('shows', 'Csak ezekre az előadásokra', 'shows', {
          hasMany: true,
          description: 'Üresen: minden előadásra.',
        }),
      ],
    },
    {
      name: 'conditions',
      label: 'Feltételek',
      type: 'blocks',
      blocks: conditionBlocks,
      admin: { description: 'Mind teljesüljön. Üresen: mindig.' },
    },
    {
      name: 'trigger',
      label: 'Hogyan érvényes',
      type: 'select',
      required: true,
      defaultValue: 'automatic',
      options: [
        { label: 'Automatikusan', value: 'automatic' },
        { label: 'Kóddal', value: 'code' },
      ],
    },
    {
      name: 'code',
      label: 'Kód',
      type: 'text',
      unique: true,
      validate: (value: unknown, { siblingData }: { siblingData: { trigger?: string } }) =>
        siblingData.trigger !== 'code' || (typeof value === 'string' && value.trim()) ? true : 'Add meg a kódot.',
      admin: {
        description: 'A vásárló ezt adja meg. Kis- és nagybetű mindegy.',
        condition: (_, sibling) => sibling?.trigger === 'code',
      },
    },
    {
      type: 'row',
      fields: [dateTime('validFrom', 'Ettől'), dateTime('validUntil', 'Eddig')],
    },
    relationship('owner', 'Csak ennek a fióknak', 'users', { description: 'Üresen: bárkinek.' }),
  ],
};

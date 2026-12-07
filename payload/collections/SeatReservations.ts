import type { CollectionConfig } from 'payload';

/**
 * The seats of seated shows: a row per seat a booking has (lib/applications/seats.ts). A seat is
 * taken while a row of it has no `expiresAt` (bought, free, tiszteletjegy) or one in the future
 * (being paid for); rows that ran out stay, as history. Written only by the server,
 * under the show's row lock — that, not an index, keeps a seat from going twice.
 */
const nobody = () => false;

export const SeatReservations: CollectionConfig = {
  slug: 'seatReservations',
  labels: { singular: 'Ülőhely', plural: 'Ülőhelyek' },
  access: { read: nobody, create: nobody, update: nobody, delete: nobody },
  admin: { hidden: true },
  fields: [
    { name: 'show', type: 'relationship', relationTo: 'shows', required: true, index: true },
    { name: 'seat', type: 'text', required: true },
    { name: 'application', type: 'relationship', relationTo: 'applications', index: true },
    { name: 'expiresAt', type: 'date', index: true },
  ],
};

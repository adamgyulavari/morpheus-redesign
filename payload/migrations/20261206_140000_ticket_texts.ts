import { type MigrateDownArgs, type MigrateUpArgs, sql } from '@payloadcms/db-postgres';

// Felületi szövegek: the tickets' texts back. 20261020_014320_show_tickets added them to
// showBooking, then 20261020_120000_show_booking_texts (run after it) replaced the whole group, so a
// database migrated in order (production) has none: the ticket pages showed the texts' paths.
// Only the missing ones are added; a text already there (edited in the admin) stays.
const TICKET_TEXTS = {
  ticket: 'Jegy',
  ticketWhen: 'Mikor',
  ticketWhere: 'Hol',
  ticketName: 'Név',
  ticketOf: '{n}. jegy ({of} közül)',
  ticketValid: 'Érvényes jegy',
  ticketUsed: 'Ezt a jegyet már felhasználták: {time}',
  ticketUsedShort: 'felhasználva',
  ticketInvalid: 'Ez a jegy nem érvényes.',
  ticketShow: 'Mutasd fel a bejáratnál.',
  ticketUse: 'Jegy felhasználása',
  ticketDone: 'Beengedve — jó szórakozást!',
  ticketUsedAlready: 'Ezt a jegyet már felhasználták.',
  myTickets: 'Jegyeim',
  myTicketsIntro: 'A bejáratnál mutasd fel a QR-kódokat, jegyenként egyet. A levélben is megvannak.',
};

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
  UPDATE "ui_texts" SET "texts" = jsonb_set("texts", '{showBooking}', ${JSON.stringify(TICKET_TEXTS)}::jsonb || coalesce("texts"->'showBooking', '{}'::jsonb), true)
  WHERE "lang" = 'hu';`);
}

// nothing to undo: the texts belong there (20261020_014320_show_tickets removes them when undone)
export async function down(_: MigrateDownArgs): Promise<void> {}

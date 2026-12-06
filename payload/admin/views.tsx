import { DefaultTemplate } from '@payloadcms/next/templates';
import { Gutter } from '@payloadcms/ui';
import { redirect } from 'next/navigation';
import type { AdminViewServerProps } from 'payload';
import type { ReactNode } from 'react';

import { userIsAdmin, userIsStaffOrAdmin } from '@/payload/access';

import Applications from './Applications';
import BillingRun from './BillingRun';
import RoomCalendar from './RoomCalendar';
import ShowTickets from './ShowTickets';

/** The admin login, coming back to this page (with its query) after it. */
function loginUrl({ initPageResult: { req }, params, searchParams }: AdminViewServerProps) {
  const admin = req.payload.config.routes.admin;
  const segments = (params?.segments as string[] | undefined) ?? [];
  const query = new URLSearchParams();
  for (const [k, v] of Object.entries(searchParams ?? {}))
    for (const one of Array.isArray(v) ? v : v == null ? [] : [v]) query.append(k, String(one));
  const here = `${admin}/${segments.join('/')}${query.size ? `?${query}` : ''}`;
  return `${admin}${req.payload.config.admin.routes.login}?redirect=${encodeURIComponent(here)}`;
}

/**
 * A custom admin page (staff only): the admin's frame, a heading, the tool. The header's actions
 * (← Weboldal) are passed on: Payload's own pages get them from the config, a custom template not.
 */
function staffPage(
  title: string | ((props: AdminViewServerProps) => Promise<string>),
  tool: (props: AdminViewServerProps) => ReactNode,
) {
  return async function StaffPage(props: AdminViewServerProps) {
    const { req, permissions, locale, visibleEntities } = props.initPageResult;
    // Payload skips its own login check on custom views: signed out (e.g. the session ran out) → the login, then back here
    if (!req.user) redirect(loginUrl(props));
    if (!userIsStaffOrAdmin(req.user)) redirect('/admin/unauthorized');
    const heading = typeof title === 'string' ? title : await title(props);
    return (
      <DefaultTemplate
        i18n={req.i18n}
        locale={locale}
        params={props.params}
        payload={req.payload}
        permissions={permissions}
        searchParams={props.searchParams}
        user={req.user ?? undefined}
        viewActions={req.payload.config.admin.components?.actions}
        visibleEntities={visibleEntities}
      >
        <Gutter>
          <h1 style={{ margin: '24px 0 16px' }}>{heading}</h1>
          {tool(props)}
        </Gutter>
      </DefaultTemplate>
    );
  };
}

/** /admin/jelentkezesek: payments, admissions and reviews in one place. */
export const ApplicationsView = staffPage('Jelentkezések', () => <Applications />);

/** /admin/teremnaptar: the room calendar. */
export const RoomCalendarView = staffPage('Teremnaptár', ({ initPageResult }) => (
  <RoomCalendar isAdmin={userIsAdmin(initPageResult.req.user)} />
));

/** /admin/szamlazas: the monthly invoices — monthly fees, kezdő instalments. */
export const BillingRunView = staffPage('Havi számlázás', () => <BillingRun />);

/** /admin/jegyek/<show id> (path: /jegyek/:show): the show's id, from the path. */
const showIdOf = (props: AdminViewServerProps) => Number((props.params?.segments as string[] | undefined)?.[1]);

/** /admin/jegyek/<show id>: a show's tickets (the door list) and Tiszteletjegy. */
export const ShowTicketsView = staffPage(
  async (props) => {
    const show = await props.initPageResult.req.payload
      .findByID({ collection: 'shows', id: showIdOf(props), depth: 1, disableErrors: true })
      .catch(() => null);
    const production = typeof show?.production === 'object' ? show.production : null;
    return `Jegyek — ${production?.title ?? 'előadás'}`;
  },
  (props) => <ShowTickets showId={showIdOf(props)} />,
);

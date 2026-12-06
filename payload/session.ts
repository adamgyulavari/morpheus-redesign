/**
 * Sessions outside Payload's own login endpoint (the magic link). They are the same as an admin
 * login: a session on the user (`useSessions`), a signed JWT and the HTTP-only `payload-token`
 * cookie — built with Payload's exported helpers, the way its login operation does it.
 *
 * Plus a "signed in" hint cookie (not HTTP-only, no secret in it) that only tells the cached public
 * pages' browser code what to show: "Fiókom" instead of "Belépés", and for staff (value `staff`)
 * the edit overlay. The pages themselves never read the session, and /admin checks the real one,
 * so a forged hint only shows buttons that lead nowhere.
 */

import { createLocalReq, getFieldsToSign, jwtSign, type Payload, type PayloadRequest } from 'payload';
import { addSessionToUser, generatePayloadCookie } from 'payload/shared';
import type { User } from '@/payload-types';
import { userIsStaffOrAdmin } from './access';

export const SIGNED_IN_COOKIE = 'morpheus-signed-in';

const DAY = 24 * 60 * 60;
/** Seconds: staff (and Payload's own admin login and refresh) — the collection's `tokenExpiration`. */
export const STAFF_SESSION = 7 * DAY;
/** Seconds: everyone else, signed in on the site — a student shouldn't have to log in every week. */
export const SITE_SESSION = 60 * DAY;
/** How long a session made on the site lasts for this user. */
export const sessionSeconds = (user: unknown) => (userIsStaffOrAdmin(user) ? STAFF_SESSION : SITE_SESSION);

/** The session id inside a token Payload just issued (no need to verify our own). */
const sidOf = (token: string): string | undefined => {
  try {
    return JSON.parse(Buffer.from(token.split('.')[1] ?? '', 'base64url').toString()).sid;
  } catch {
    return undefined;
  }
};

/** The hint's value: `staff` for staff and admins, `1` for everyone else. */
export const signedInValue = (user: unknown) => (userIsStaffOrAdmin(user) ? 'staff' : '1');

/** Set-Cookie value for the hint; `expires` in the past removes it. */
export function signedInCookie(expires: Date, user?: unknown): string {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  return `${SIGNED_IN_COOKIE}=${signedInValue(user)}; Path=/; Expires=${expires.toUTCString()}; SameSite=Lax${secure}`;
}

/** Adds the hint cookie to a Payload REST response (login / refresh / logout hooks). */
export function setSignedInHint(req: PayloadRequest, expires: Date, user?: unknown) {
  req.responseHeaders ??= new Headers();
  req.responseHeaders.append('Set-Cookie', signedInCookie(expires, user));
}

/**
 * A new session for the user, as long as `sessionSeconds` says: the token and the `payload-token`
 * cookie to set. `replacing`: a token Payload's own login / password reset just issued (its length
 * is the staff one), whose session this one takes the place of.
 */
export async function issueSession(payload: Payload, userId: number | string, replacing?: string) {
  const req = await createLocalReq({}, payload);
  // the raw row, as Payload's login uses it: addSessionToUser writes the whole object back
  const user = (await payload.db.findOne({
    collection: 'users',
    req,
    where: { id: { equals: userId } },
  })) as User | null;
  if (!user) throw new Error(`issueSession: no user ${userId}`);
  const base = payload.collections.users.config;
  const collectionConfig = { ...base, auth: { ...base.auth, tokenExpiration: sessionSeconds(user) } };
  const old = replacing && sidOf(replacing);
  if (old) user.sessions = (user.sessions ?? []).filter((s) => s.id !== old);
  const { sid } = await addSessionToUser({ collectionConfig, payload, req, user });
  const fieldsToSign = getFieldsToSign({ collectionConfig, email: user.email, sid, user });
  const { exp, token } = await jwtSign({
    fieldsToSign,
    secret: payload.secret,
    tokenExpiration: collectionConfig.auth.tokenExpiration,
  });
  const cookie = generatePayloadCookie({
    collectionAuthConfig: collectionConfig.auth,
    cookiePrefix: payload.config.cookiePrefix,
    returnCookieAsObject: true,
    token,
  });
  return { token, expires: new Date(exp * 1000), cookie, user };
}

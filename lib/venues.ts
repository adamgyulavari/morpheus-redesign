/**
 * A venue in words: its hall's name (none for a plain address, like our own rooms), its address,
 * and an optional short label. Each place on the site takes the form it has room for.
 */

export type VenueParts = {
  name?: string | null;
  shortName?: string | null;
  address?: { postalCode?: string | null; city?: string | null; street?: string | null } | null;
};

const clean = (s: string | null | undefined) => s?.trim() || '';

/** "2013 Pomáz, Huszár u. 3." (as much of it as is known). */
export function addressLine(v: VenueParts): string {
  const a = v.address ?? {};
  const town = [clean(a.postalCode), clean(a.city)].filter(Boolean).join(' ');
  return [town, clean(a.street)].filter(Boolean).join(', ');
}

/** Lists, the checkout, the admin: the hall (and its town, unless its name says it), or the address. */
export function venueLabel(v: VenueParts): string {
  const name = clean(v.name);
  const city = clean(v.address?.city);
  if (!name) return addressLine(v);
  return city && !name.toLowerCase().includes(city.toLowerCase()) ? `${name}, ${city}` : name;
}

/** Where to go: the hall and its full address, each on its own line (the checkout, e-mails, the ticket). */
export function venuePlaceLines(v: VenueParts): string[] {
  return [clean(v.name), addressLine(v)].filter(Boolean);
}

/** The same on one line (calendar entries, llms.txt, after a title). */
export function venuePlace(v: VenueParts): string {
  return venuePlaceLines(v).join(', ');
}

/** Where there is little room (the home page's next show, the account's tickets). */
export function venueShort(v: VenueParts): string {
  return clean(v.shortName) || clean(v.name) || clean(v.address?.street) || clean(v.address?.city);
}

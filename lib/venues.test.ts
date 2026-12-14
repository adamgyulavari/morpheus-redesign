import { describe, expect, it } from 'vitest';

import { addressLine, venueLabel, venuePlace, venueShort } from './venues';

const frankel = {
  address: { postalCode: '1027', city: 'Budapest', street: 'Frankel Leó út 6.' },
  shortName: 'Frankel Leó út 6.',
};
const voke = {
  name: 'VOKE József Attila Művelődési Központ',
  address: { postalCode: '2120', city: 'Dunakeszi', street: 'Barátság útja 29.' },
};
const pomaz = { name: 'Pomázi Művelődési Ház', address: { postalCode: '2013', city: 'Pomáz', street: 'Huszár u. 3.' } };

describe('a venue in words', () => {
  it('an address alone (our own rooms)', () => {
    expect(addressLine(frankel)).toBe('1027 Budapest, Frankel Leó út 6.');
    expect(venueLabel(frankel)).toBe('1027 Budapest, Frankel Leó út 6.');
    expect(venuePlace(frankel)).toBe('1027 Budapest, Frankel Leó út 6.');
    expect(venueShort(frankel)).toBe('Frankel Leó út 6.');
  });
  it('a hall: its town added unless its name says it', () => {
    expect(venueLabel(voke)).toBe('VOKE József Attila Művelődési Központ, Dunakeszi');
    expect(venueLabel(pomaz)).toBe('Pomázi Művelődési Ház');
    expect(venuePlace(voke)).toBe('VOKE József Attila Művelődési Központ, 2120 Dunakeszi, Barátság útja 29.');
    expect(venueShort(voke)).toBe('VOKE József Attila Művelődési Központ');
  });
  it('a town only', () => {
    const v = { name: 'Hankó István Művészeti Központ', address: { city: 'Gyömrő' } };
    expect(venuePlace(v)).toBe('Hankó István Művészeti Központ, Gyömrő');
  });
});

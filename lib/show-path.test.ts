import { describe, expect, it } from 'vitest';
import { showByKey, showKey, showPath } from './show-path';

const venue = (city: string, shortName = 'Terem', name = 'Terem') => ({ name, shortName, address: { city } });
const show = (date: string, time: string, v = venue('Dunakeszi')) => ({ date, time, venue: v });

describe('show paths', () => {
  const a = show('2027-02-06', '19:00');
  const b = show('2027-03-01', '19:00', venue('Érd'));
  const shows = [a, b];

  it('is the date and the town', () => {
    expect(showKey(a, shows)).toBe('2027-02-06-dunakeszi');
    expect(showKey(b, shows)).toBe('2027-03-01-erd');
    expect(showPath('az-egerfogo', a, shows)).toBe('/repertoar/az-egerfogo/2027-02-06-dunakeszi');
  });

  it('uses the short name when the venue has no town', () => {
    const c = show('2027-04-01', '18:00', { name: 'Kis Színház', shortName: 'Kisszínpad', address: { city: '' } });
    expect(showKey(c, [c])).toBe('2027-04-01-kisszinpad');
  });

  it('adds the time when there are two that day, at the same place', () => {
    const early = show('2027-02-06', '15:00');
    const both = [early, a, b];
    expect(showKey(early, both)).toBe('2027-02-06-dunakeszi-1500');
    expect(showKey(a, both)).toBe('2027-02-06-dunakeszi-1900');
    expect(showByKey(both, '2027-02-06-dunakeszi-1900')).toBe(a);
    // a link shared before the second was added still opens: the earlier one
    expect(showByKey(both, '2027-02-06-dunakeszi')).toBe(early);
  });

  it('adds the hall when two are at the same time, in one town', () => {
    const big = show('2027-02-06', '19:00', venue('Budapest', 'Nagyterem'));
    const small = show('2027-02-06', '19:00', venue('Budapest', 'Kisszínpad'));
    const both = [big, small];
    expect(showKey(big, both)).toBe('2027-02-06-budapest-1900-nagyterem');
    expect(showKey(small, both)).toBe('2027-02-06-budapest-1900-kisszinpad');
    expect(showByKey(both, '2027-02-06-budapest-1900-kisszinpad')).toBe(small);
    expect(showByKey(both, '2027-02-06-budapest')).toBe(big);
  });

  it('finds a date by its path, and nothing for an unknown one', () => {
    expect(showByKey(shows, '2027-03-01-erd')).toBe(b);
    // a link with a time, after the other show that day was removed
    expect(showByKey(shows, '2027-02-06-dunakeszi-1900')).toBe(a);
    expect(showByKey(shows, '2027-02-07-dunakeszi')).toBeUndefined();
  });
});

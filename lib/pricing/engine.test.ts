import { describe, expect, it } from 'vitest';

import { type Buyer, type CouponRule, type PriceLine, priceOrder, withDiscounts } from './engine';

const now = new Date('2027-01-10T12:00:00Z');
const guest: Buyer = { userId: 7, roles: ['guest'] };
const student: Buyer = { userId: 8, roles: ['student'] };

const coupon = (over: Partial<CouponRule> & Pick<CouponRule, 'id'>): CouponRule => ({
  label: `Kupon ${over.id}`,
  value: { type: 'percent', amount: 10 },
  scope: { kinds: ['show'], shows: [] },
  conditions: [],
  ...over,
});

const workshop: PriceLine = { kind: 'workshop', label: 'Nyitott Műhely', quantity: 1, unitPrice: 5000 };
const show = (id: number, quantity = 2, unitPrice = 5500): PriceLine => ({
  kind: 'show',
  show: id,
  label: `Előadás ${id}`,
  quantity,
  unitPrice,
});

const studentPrice = coupon({
  id: 1,
  label: 'Morpheus hallgató',
  value: { type: 'percent', amount: 50 },
  scope: { kinds: ['workshop'], shows: [] },
  conditions: [{ type: 'role', role: 'student' }],
});
const pair = coupon({
  id: 2,
  label: 'Két előadás',
  scope: { kinds: ['show'], shows: [11, 12] },
  conditions: [{ type: 'minItems', count: 2 }],
});
const bulk = coupon({
  id: 3,
  label: 'Mennyiségi',
  value: { type: 'percent', amount: 20 },
  scope: { kinds: ['show'], shows: [11, 12] },
  conditions: [{ type: 'minQuantity', count: 10 }],
});

describe('priceOrder', () => {
  it('no coupon: the list price', () => {
    const p = priceOrder({ lines: [show(11)], coupons: [], buyer: guest, now });
    expect(p).toMatchObject({ list: 11000, total: 11000, discounts: [] });
    expect(p.lines[0]).toMatchObject({ gross: 11000, total: 11000, discounts: [] });
  });

  it('the student price: only for a student, only on a workshop', () => {
    expect(priceOrder({ lines: [workshop], coupons: [studentPrice], buyer: student, now }).total).toBe(2500);
    expect(priceOrder({ lines: [workshop], coupons: [studentPrice], buyer: guest, now }).total).toBe(5000);
    expect(priceOrder({ lines: [show(11)], coupons: [studentPrice], buyer: student, now }).total).toBe(11000);
  });

  it('rounds to whole forints, as the old student price did', () => {
    const odd = { ...workshop, unitPrice: 3333 };
    const p = priceOrder({ lines: [odd], coupons: [studentPrice], buyer: student, now });
    expect(p.total).toBe(1667);
    expect(p.discounts).toEqual([{ coupon: 1, label: 'Morpheus hallgató', percent: 50, amount: 1666 }]);
  });

  it('a pair: both shows of the scope in the order', () => {
    const one = priceOrder({ lines: [show(11)], coupons: [pair], buyer: guest, now });
    expect(one.total).toBe(11000);
    const both = priceOrder({ lines: [show(11), show(12)], coupons: [pair], buyer: guest, now });
    expect(both).toMatchObject({ list: 22000, total: 19800 });
    expect(both.discounts).toEqual([{ coupon: 2, label: 'Két előadás', percent: 10, amount: 2200 }]);
    // another show doesn't count towards the pair, and isn't discounted
    const other = priceOrder({ lines: [show(11), show(99)], coupons: [pair], buyer: guest, now });
    expect(other.total).toBe(22000);
  });

  it('a quantity: only the lines with enough', () => {
    const p = priceOrder({ lines: [show(11, 10), show(12, 2)], coupons: [bulk], buyer: guest, now });
    expect(p.lines.map((l) => l.total)).toEqual([44000, 11000]);
  });

  it('several on one line add up', () => {
    const p = priceOrder({ lines: [show(11, 10), show(12, 10)], coupons: [pair, bulk], buyer: guest, now });
    expect(p.lines[0]).toMatchObject({ gross: 55000, total: 38500 });
    expect(p.lines[0]?.discounts.map((d) => d.amount)).toEqual([5500, 11000]);
    expect(p.discounts).toEqual([
      { coupon: 2, label: 'Két előadás', percent: 10, amount: 11000 },
      { coupon: 3, label: 'Mennyiségi', percent: 20, amount: 22000 },
    ]);
    expect(p.total).toBe(77000);
  });

  it('never below zero', () => {
    const big = coupon({ id: 4, value: { type: 'percent', amount: 80 } });
    const p = priceOrder({ lines: [show(11)], coupons: [big, big], buyer: guest, now });
    expect(p.total).toBe(0);
    expect(p.lines[0]?.discounts.reduce((s, d) => s + d.amount, 0)).toBe(11000);
  });

  it('limits: dates, owner, code', () => {
    const lines = [show(11)];
    const late = coupon({ id: 5, validFrom: '2027-02-01T00:00:00Z' });
    const over = coupon({ id: 6, validUntil: '2027-01-01T00:00:00Z' });
    const someoneElse = coupon({ id: 7, owner: 99 });
    const mine = coupon({ id: 8, owner: 7 });
    const coded = coupon({ id: 9, code: 'POMAZ' });
    const total = (c: CouponRule, codes?: string[]) =>
      priceOrder({ lines, coupons: [c], buyer: guest, now, codes }).total;
    expect(total(late)).toBe(11000);
    expect(total(over)).toBe(11000);
    expect(total(someoneElse)).toBe(11000);
    expect(total(mine)).toBe(9900);
    expect(total(coded)).toBe(11000);
    expect(total(coded, [' pomaz '])).toBe(9900);
  });
});

describe('withDiscounts', () => {
  it('names the discounts after the line', () => {
    expect(withDiscounts('Műhely', [])).toBe('Műhely');
    expect(withDiscounts('Műhely', [{ label: 'Morpheus hallgató', percent: 50 }])).toBe(
      'Műhely (Morpheus hallgató, −50%)',
    );
  });
});

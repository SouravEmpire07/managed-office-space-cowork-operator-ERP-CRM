import { describe, expect, test } from 'vitest';
import { demoSnapshot } from '../__fixtures__/demo';
import { attribution } from './attribution';
import { anniversariesBetween, buildingFinance, costParts, financeData, lockinStatusOf, rentInForce, seatPrice } from './finance';
import { STAGES } from './stages';

const AS_OF = '2026-11-04';
const s = demoSnapshot();
const at = attribution(s, AS_OF);
const B = (code: string) => s.buildings.find((b) => b.code === code)!;

describe('buildingFinance', () => {
  test('a complete building has revenue, landlord cost, operating cost and contribution', () => {
    expect(buildingFinance(s, B('BLR01'), AS_OF, at)).toMatchObject({
      seatRev: 2541400, rev: 2637400, land: 1480000, landSource: 'landlord lease',
      op: 515000, contrib: 642400, potential: 4560000, revSource: 'calculated',
    });
  });
  test('missing lease rent and an unpriced agreement make contribution null with both reasons', () => {
    expect(buildingFinance(s, B('HYD01'), AS_OF, at)).toMatchObject({
      land: null, landWhy: 'Lease rent or CAM not recorded', op: 380000, contrib: null,
      contribWhy: '1 agreement(s) without price; Lease rent or CAM not recorded', unpriced: 1,
    });
  });
});

describe('seat price and lock-in', () => {
  test('average seat price is weighted by signed active seats', () => {
    const sp = seatPrice(s, B('BLR01'), AS_OF);
    expect(sp).toMatchObject({ source: 'calculated', seats: 290 });
    expect(sp.value).toBeCloseTo(8763.45, 2);
  });
  test('lock-in status comes from the head lease (start + lock-in months), not the building record', () => {
    expect(lockinStatusOf(s, B('BLR01'), AS_OF)).toBe('In lock-in'); // 2024-10-01 + 60 months
    expect(lockinStatusOf(s, B('BLR02'), AS_OF)).toBe('Out of lock-in'); // 2025-01-01 + 18 months
  });
  test('a lease that has not started, or has ended, never puts the building "In lock-in"', () => {
    const pun = B('PUN01');
    const lease = s.leases.find((l) => l.buildingId === pun.id)!;
    expect(lockinStatusOf(s, pun, '2025-12-31')).toBe('Lease not started'); // its lease starts later
    const ended = { ...s, leases: s.leases.map((l) => (l.id === lease.id ? { ...l, endDate: '2026-12-31', lockinMonths: 60 } : l)) };
    expect(lockinStatusOf(ended, pun, '2027-02-01')).toBe('Lease ended'); // ended inside its lock-in
    expect(lockinStatusOf(ended, pun, '2026-12-01')).toBe('In lock-in');
  });
  test('rent shown on the building is the sum of every lease in force, like the P&L', () => {
    const b = B('BLR01');
    const one = s.leases.find((l) => l.buildingId === b.id && l.rent != null)!;
    const two = { ...s, leases: [...s.leases, { ...one, id: 'extra', landlord: 'Second landlord', rent: 300000 }] };
    expect(rentInForce(s, b, AS_OF)).toMatchObject({ rent: one.rent });
    expect(rentInForce(two, b, AS_OF)).toMatchObject({ rent: (one.rent as number) + 300000 });
    expect(rentInForce(two, b, AS_OF).leases).toHaveLength(2);
  });
});

describe('costs and forecast', () => {
  test('cost parts split rent, CAM, parking and operating categories', () => {
    expect(costParts(s, B('BLR01'), AS_OF)).toMatchObject({
      rent: 1150000, cam: 270000, parking: 60000, opsTotal: 515000, src: 'lease',
    });
  });
  test('anniversaries count escalations strictly after "from" and up to "to"', () => {
    expect(anniversariesBetween('2025-04-01', '2026-11-04', '2027-11-04')).toBe(1);
    expect(anniversariesBetween(null, '2026-11-04', '2027-11-04')).toBe(0);
  });
  test('the forecast covers twelve months starting with the as-of month', () => {
    const fd = financeData(s, s.buildings, AS_OF, [...STAGES]);
    expect(fd.proj).toHaveLength(12);
    expect(fd.proj[0].date).toBe(AS_OF);
    expect(fd.proj[1].date).toBe('2026-12-01');
  });
});

import { describe, expect, test } from 'vitest';
import { demoSnapshot } from '../__fixtures__/demo';
import { clientFin } from './clients';
import { events } from './events';
import { dataIssues } from './quality';
import { STAGES } from './stages';
import type { AgreementInput, AllocationInput } from './validate';
import { validateAgreement, validateBuilding, validateCharge, validateClient, validateCost, validateFloor, validateLease, MAX_MONEY } from './validate';

const AS_OF = '2026-11-04';

describe('clientFin', () => {
  test('current revenue is the signed in-force value, including unallocated seats when unfiltered', () => {
    const s = demoSnapshot();
    const nimbus = clientFin(s, s.clients.find((c) => c.alias === 'NWA')!, AS_OF, null, false, [...STAGES]);
    // a1 846000 fully allocated + a12 184000 (12 of 20 seats on floors, 8 unallocated still counted)
    expect(nimbus.rev).toBe(1030000);
    expect(nimbus.unalloc).toBe(8);
    expect(nimbus.managers).toEqual(['Priya Menon']);
  });
  test('an unpriced agreement makes revenue null, never 0', () => {
    const s = demoSnapshot();
    const legal = clientFin(s, s.clients.find((c) => c.alias === 'MDL')!, AS_OF, null, false, [...STAGES]);
    expect(legal.rev).toBeNull();
    expect(legal.revNA).toBe(true);
  });
});

describe('events', () => {
  test('client lock-in end appears with days from the as-of date', () => {
    const s = demoSnapshot();
    expect(events(s, AS_OF).find((e) => e.type === 'Client lock-in ends' && e.who === 'Nimbus Analytics'))
      .toMatchObject({ date: '2026-11-15', days: 11, kind: 'agreement', ref: 'a12' });
  });
});

describe('dataIssues', () => {
  test('the demo data raises its known findings', () => {
    const iss = dataIssues(demoSnapshot(), AS_OF);
    expect(iss).toContainEqual(expect.objectContaining({
      sev: 'warn', ref: 'BLR02-F03',
      msg: 'Billable seats not recorded: occupancy and availability are not calculated for this floor.',
      target: { kind: 'building', id: 'c2' },
    }));
    expect(iss).toContainEqual(expect.objectContaining({ sev: 'warn', area: 'Agreement', ref: 'Meridian Legal' }));
    expect(iss).toContainEqual(expect.objectContaining({ sev: 'info', ref: 'Nimbus Analytics', msg: expect.stringMatching(/^8 contracted seat/) }));
  });
  test('the three checks the database forbids still work on a snapshot', () => {
    const s = demoSnapshot();
    const f2 = s.floors.find((f) => f.id === 'f2')!;
    f2.rentableSeats = 200; // > total 130
    f2.carpetArea = 99999;  // > chargeable
    s.agreements.find((a) => a.id === 'a2')!.endDate = '2024-01-01'; // before start
    const msgs = dataIssues(s, AS_OF).filter((i) => i.sev === 'bad').map((i) => i.msg);
    expect(msgs).toContain('Billable seats are higher than total seats.');
    expect(msgs).toContain('End date is before start date.');
    expect(dataIssues(s, AS_OF).map((i) => i.msg)).toContain('Carpet area is larger than chargeable area.');
  });
  test('a signed agreement with a price but no billing cycle is flagged (its revenue is unknown)', () => {
    const s = demoSnapshot();
    s.agreements.find((a) => a.id === 'a2')!.billing = null;
    expect(dataIssues(s, AS_OF)).toContainEqual(expect.objectContaining({
      sev: 'warn', area: 'Agreement', msg: expect.stringMatching(/^No billing cycle/),
    }));
  });
});

describe('validateAgreement', () => {
  const base: AgreementInput = {
    clientId: 'k3', stage: 'agreement_signed', manager: null, signedDate: '2026-11-01', startDate: '2027-01-01',
    endDate: '2027-12-31', workstations: 20, pricePerWs: 9000, billing: 'monthly', lockinMonths: 12,
    noticeMonths: 3, deposit: null, broker: null, brokerPct: null, escalationPct: null,
  };
  const twoRowsOnF6: AllocationInput[] = [
    { floorId: 'f6', workstations: 10, startDate: '2027-01-01', endDate: '2027-12-31' },
    { floorId: 'f6', workstations: 10, startDate: '2027-01-01', endDate: '2027-12-31' },
  ];
  test('rows on the same floor are summed before checking capacity (deliberate fix vs the demo)', () => {
    expect(validateAgreement(demoSnapshot(), base, twoRowsOnF6, '', null).override_reason)
      .toBe('Over billable seats on BLR02-F01 by 5. Reduce seats, or give a reason to save anyway.');
  });
  test('a reason allows saving over capacity', () => {
    expect(validateAgreement(demoSnapshot(), base, twoRowsOnF6, 'Client takes the break-out area', null).override_reason).toBeUndefined();
  });
  test('term sheet signed needs a signed date', () => {
    expect(validateAgreement(demoSnapshot(), { ...base, stage: 'term_signed', signedDate: null }, [], '', null).signed)
      .toBe('Term sheet signed needs a signed date.');
  });
  test('allocated seats cannot exceed contracted seats', () => {
    const rows: AllocationInput[] = [{ floorId: 'f7', workstations: 25, startDate: '2027-01-01', endDate: '2027-12-31' }];
    expect(validateAgreement(demoSnapshot(), base, rows, '', null).alloc)
      .toBe('25 seats allocated but only 20 contracted. Reduce seats or raise the contracted count.');
  });
  test('allocation dates must sit inside the agreement', () => {
    const rows: AllocationInput[] = [{ floorId: 'f7', workstations: 5, startDate: '2026-12-01', endDate: '2027-12-31' }];
    expect(validateAgreement(demoSnapshot(), base, rows, '', null).alloc).toBe('Floor dates must sit inside the agreement dates.');
  });
});

describe('entity validators', () => {
  test('building code format and uniqueness', () => {
    const s = demoSnapshot();
    expect(validateBuilding(s, { code: 'blr-1', name: 'X', city: 'Pune' }, null).code).toBe('Use 2–10 letters or digits.');
    expect(validateBuilding(s, { code: 'BLR01', name: 'X', city: 'Pune' }, null).code).toBe('Another building already uses this code.');
    expect(validateBuilding(s, { code: 'BLR01', name: 'X', city: 'Pune' }, 'c1').code).toBeUndefined();
  });
  test('floor label, rentable ≤ total, and capacity below signed seats', () => {
    const s = demoSnapshot();
    expect(validateFloor(s, { buildingId: 'c1', label: 'X', level: 1, type: 'Office' }, null, AS_OF).label).toBe('Use a number, G or B.');
    expect(validateFloor(s, { buildingId: 'c1', label: '9', level: 9, type: 'Office', totalSeats: 10, rentableSeats: 11 }, null, AS_OF).rentable)
      .toBe('Billable seats cannot be more than total seats.');
    expect(validateFloor(s, { buildingId: 'c1', label: '1', level: 1, type: 'Office', totalSeats: 130, rentableSeats: 50 }, 'f2', AS_OF).rentable)
      .toBe('Signed seats (96) would exceed this capacity.');
  });
  test('client alias and lease dates', () => {
    const s = demoSnapshot();
    expect(validateClient(s, { name: 'X', alias: 'NWA' }, null).alias).toBe('Another client already uses this code.');
    expect(validateLease({ landlord: 'L', buildingId: 'c1', startDate: '2026-01-01', endDate: '2025-01-01' }).end)
      .toBe('End date is before start date.');
  });
  test('whole-number fields reject fractions instead of reaching the database', () => {
    const s = demoSnapshot();
    const base: AgreementInput = {
      clientId: 'k1', stage: 'prospect', manager: null, signedDate: null, startDate: '2027-01-01', endDate: null, workstations: 5,
      pricePerWs: null, billing: null, lockinMonths: 1.5, noticeMonths: 2.5, deposit: null, broker: null, brokerPct: null, escalationPct: null,
    };
    const e = validateAgreement(s, base, [{ floorId: 'f7', workstations: 2.5, startDate: '', endDate: null }], '', null);
    expect(e.lockin).toBe('Whole number of months.');
    expect(e.notice).toBe('Whole number of months.');
    expect(e.alloc).toBe('Each floor row needs a floor and a whole number of seats above 0.');
    expect(validateFloor(s, { buildingId: 'c1', label: '9', level: 1.5, type: 'Office', totalSeats: 10.5 }, null, AS_OF))
      .toMatchObject({ level: 'Whole number.', total: 'Whole number of seats.' });
    expect(validateLease({ landlord: 'L', buildingId: 'c1', startDate: '2026-01-01', lockinMonths: 2.5, rent: -1 }))
      .toMatchObject({ lockin: 'Whole number of months.', rent: 'Cannot be negative.' });
  });
  test('cost and charge: amount and dates', () => {
    expect(validateCost({ buildingId: 'c1', category: 'Utilities', description: 'x', amount: -5, startDate: '2026-01-01' }).amount).toBe('Cannot be negative.');
    expect(validateCost({ buildingId: 'c1', description: 'x', amount: 5, startDate: '2026-01-01' }).category).toBe('Required.');
    expect(validateCharge({ agreementId: 'a1', floorId: 'f1', category: 'Parking', amount: -1, startDate: '2026-02-01', endDate: '2026-01-01' }))
      .toEqual({ amount: 'Cannot be negative.', end: 'End date is before start date.' });
    expect(validateCharge({ agreementId: 'a1', category: 'Parking', amount: 10 })).toEqual({ floor: 'Required.', start: 'Required.' });
  });
  test('values that would overflow a column are rejected with field messages', () => {
    const s = demoSnapshot();
    const agBase: AgreementInput = {
      clientId: 'k3', stage: 'prospect', manager: null, signedDate: null, startDate: '2027-01-01', endDate: null, workstations: 5,
      pricePerWs: null, billing: null, lockinMonths: null, noticeMonths: null, deposit: null, broker: null, brokerPct: null, escalationPct: null,
    };
    expect(validateAgreement(s, { ...agBase, pricePerWs: 1e15, brokerPct: 150, escalationPct: 100, workstations: 3e9 }, [], '', null))
      .toMatchObject({ price: 'Too large. Use 999,999,999,999.99 or less.', brokerPct: 'Cannot be more than 100.', ws: 'Too large. Use 2,147,483,647 or less.' });
    expect(validateCost({ buildingId: 'c1', category: 'Utilities', description: 'x', amount: 1e15, startDate: '2026-01-01' }).amount)
      .toBe('Too large. Use 999,999,999,999.99 or less.');
    expect(validateCost({ buildingId: 'c1', category: 'Utilities', description: 'x', amount: MAX_MONEY, startDate: '2026-01-01' }).amount).toBeUndefined();
    expect(validateLease({ landlord: 'L', buildingId: 'c1', startDate: '2026-01-01', escalationPct: 100.5, lockinMonths: 3e9 }))
      .toMatchObject({ escalation: 'Cannot be more than 100.', lockin: 'Too large. Use 2,147,483,647 or less.' });
    expect(validateFloor(s, { buildingId: 'c1', label: '9', level: 1, type: 'Office', totalSeats: 3e9 }, null, AS_OF).total)
      .toBe('Too large. Use 2,147,483,647 or less.');
    expect(validateBuilding(s, { code: 'ZZ9', name: 'n', city: 'c', parkingSlots: 3e9, targetPrice: 1e13 }, null))
      .toMatchObject({ parkingSlots: 'Too large. Use 2,147,483,647 or less.', targetPrice: 'Too large. Use 999,999,999,999.99 or less.' });
  });
});

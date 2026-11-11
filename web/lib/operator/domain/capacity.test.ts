import { describe, expect, test } from 'vitest';
import { demoSnapshot } from '../__fixtures__/demo';
import { attribution, monthlyValue } from './attribution';
import { buildingStats, floorStats } from './capacity';

const AS_OF = '2026-11-04';
const s = demoSnapshot();
const F = (id: string) => floorStats(s, s.floors.find((f) => f.id === id)!, AS_OF);

describe('floorStats', () => {
  test('occupied counts agreement-signed allocations in force', () => {
    expect(F('f2')).toMatchObject({ valid: true, occ: 96, com: 0, pipe: 0, available: 24, free: 24, occPct: 0.8, over: 0 });
  });
  test('future signed seats are committed, not occupied', () => {
    expect(F('f6')).toMatchObject({ occ: 41, com: 64, available: 79, free: 15 });
  });
  test('earlier stages are pipeline only', () => {
    expect(F('f7')).toMatchObject({ occ: 24, pipe: 70, available: 96 });
  });
  test('no rentable capacity → figures are null with a reason', () => {
    expect(F('f8')).toMatchObject({ valid: false, occPct: null, available: null, reason: 'Rentable capacity not recorded' });
    expect(F('f1').reason).toBe('Not leasable');
  });
});

describe('buildingStats', () => {
  test('occupancy is over valid floors only', () => {
    const st = buildingStats(s, s.buildings[0], AS_OF);
    expect(st).toMatchObject({ floors: 5, leasable: 4, validN: 4, rent: 480, occValid: 290 });
    expect(st.occPct).toBeCloseTo(0.604167, 5);
  });
});

describe('attribution', () => {
  test('each signed agreement in force is counted once', () => {
    const at = attribution(s, AS_OF);
    expect(at).toMatchObject({ inForce: 9, unpriced: 1, current: 5263800, attributed: 5190200, notAttributed: 73600 });
    expect(at.floorRev.f2).toBe(824000);
  });
  test('quarterly billing is divided by three; no price means null', () => {
    expect(monthlyValue(s.agreements.find((a) => a.id === 'a4')!)).toBe(528000);
    expect(monthlyValue(s.agreements.find((a) => a.id === 'a8')!)).toBeNull();
  });
});

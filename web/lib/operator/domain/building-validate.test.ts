import { describe, expect, test } from 'vitest';
import { demoSnapshot } from '../__fixtures__/demo';
import { validateBuilding } from './validate';

const s = demoSnapshot();
const base = { code: 'GTP2', name: 'GTP Two', city: 'Bengaluru' };

describe('validateBuilding — only what the building owns', () => {
  test('a minimal building is valid', () => {
    expect(validateBuilding(s, base, null)).toEqual({});
  });

  test('rent, lease terms and seats are not building inputs any more (they come from the lease and floors)', () => {
    // Even nonsense in the retired fields is ignored rather than validated or saved.
    expect(validateBuilding(s, { ...base, currentRent: -5, handoverRent: -5, totalSeats: 1.5 }, null)).toEqual({});
  });

  test('the fields it does own are still checked', () => {
    const e = validateBuilding(s, { ...base, targetPrice: -1, parkingSlots: 2.5, parkingCost: -10, totalArea: -100 }, null);
    expect(e).toMatchObject({ targetPrice: 'Cannot be negative.', parkingCost: 'Cannot be negative.', totalArea: 'Cannot be negative.', parkingSlots: 'Whole number of slots.' });
  });
});

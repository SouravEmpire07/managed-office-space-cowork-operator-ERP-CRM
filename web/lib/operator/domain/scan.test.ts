import { describe, expect, test } from 'vitest';
import { amount, SAMPLE_DOC_TEXT, scanText, textDate } from './scan';

describe('document scan', () => {
  test('written dates become ISO', () => {
    expect(textDate('01/10/2024')).toBe('2024-10-01');
    expect(textDate('1st January 2026')).toBe('2026-01-01');
    expect(textDate('March 5, 2025')).toBe('2025-03-05');
    expect(textDate('next week')).toBeNull();
  });

  test('amounts read Indian grouping, lakhs and crores', () => {
    expect(amount('14,50,000')).toBe(1450000);
    expect(amount('14.5', 'lakh')).toBe(1450000);
    expect(amount('2', 'cr')).toBe(20000000);
    expect(amount('abc')).toBeNull();
  });

  test('the sample lease summary yields every building field', () => {
    const found = Object.fromEntries(scanText(SAMPLE_DOC_TEXT).map((f) => [f.field, f.value]));
    expect(found).toMatchObject({
      name: 'Skyline Business Park',
      code: 'BLR05',
      city: 'Bengaluru',
      microMarket: 'Outer Ring Road (ORR)',
      handoverRent: 1450000,
      currentRent: 1522500,
      lockinEnd: '2027-10-01',
      totalArea: 62500,
      totalSeats: 640,
      avgPrice: 8600,
      targetPrice: 9000,
      parkingSlots: 60,
      parkingCost: 90000,
      parkingRevenue: 120000,
    });
  });

  test('a lock-in period with no start date is information only', () => {
    const out = scanText('Lock-in period: 24 months.');
    expect(out).toEqual([expect.objectContaining({ field: null, label: 'Lock-in period', value: '24 months' })]);
  });

  test('text with nothing recognisable returns nothing', () => {
    expect(scanText('Hello there.')).toEqual([]);
  });
});

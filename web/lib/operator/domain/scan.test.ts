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

  test('the sample lease summary fills the fields the BUILDING owns', () => {
    const found = Object.fromEntries(scanText(SAMPLE_DOC_TEXT).filter((f) => f.field).map((f) => [f.field, f.value]));
    expect(found).toEqual({
      name: 'Skyline Business Park',
      code: 'BLR05',
      address: expect.any(String),
      city: 'Bengaluru',
      microMarket: 'Outer Ring Road (ORR)',
      totalArea: 62500,
      targetPrice: 9000,
      parkingSlots: 60,
      parkingCost: 90000,
      parkingRevenue: 120000,
    });
  });

  test('rent, lease start, lock-in and seats are offered as information pointing to the right tab — never written to the building', () => {
    const info = scanText(SAMPLE_DOC_TEXT).filter((f) => f.field === null);
    const byLabel = Object.fromEntries(info.map((f) => [f.label, f.value]));
    expect(byLabel).toMatchObject({
      'Rent at lease start — add on the Landlord lease tab': '₹14,50,000',
      'Current rent — add on the Landlord lease tab': '₹15,22,500',
      'Lease start date — add on the Landlord lease tab': '01 Oct 2024',
      'Lock-in period — add on the Landlord lease tab': '36 months',
      'Seats — enter billable seats per floor on the Floors tab': 640,
    });
  });

  test('a stated lock-in end with no period is information to check against the lease', () => {
    const out = scanText('The lock-in runs until 31/03/2028.');
    expect(out).toEqual([expect.objectContaining({ field: null, value: '31 Mar 2028' })]);
  });

  test('text with nothing recognisable returns nothing', () => {
    expect(scanText('Hello there.')).toEqual([]);
  });
});

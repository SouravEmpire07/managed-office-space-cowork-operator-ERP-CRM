import { describe, expect, test } from 'vitest';
import { compareFloorCodes } from './codes';
import { demoSnapshot } from '../__fixtures__/demo';
import { floorCode, guessCategory } from './codes';
import { activeOn, addMonths, daysBetween, fdate, todayInKolkata } from './dates';
import { count, inr, lakh, pct } from './format';
import { STAGES, STAGE_LABEL, isContracted } from './stages';

const s = demoSnapshot();
const b = (id: string) => s.buildings.find((x) => x.id === id)!;
const f = (id: string) => s.floors.find((x) => x.id === id)!;

describe('codes', () => {
  test('floor codes pad numeric labels and keep letters', () => {
    expect(floorCode(b('c1'), f('f2'))).toBe('BLR01-F01');
    expect(floorCode(b('c1'), f('f1'))).toBe('BLR01-FG');
    expect(floorCode(b('c3'), f('f9'))).toBe('HYD01-FB');
  });
  test('document category is guessed from the file name', () => {
    expect(guessCategory('Lease deed 2024.pdf')).toBe('Lease agreement');
    expect(guessCategory('Floor plan L3.pdf')).toBe('Floor plan');
    expect(guessCategory('random.pdf')).toBe('Other');
  });
});

describe('dates', () => {
  test('month arithmetic and day differences', () => {
    expect(addMonths('2026-05-15', 6)).toBe('2026-11-15');
    expect(addMonths('2027-01-01', -1)).toBe('2026-12-01');
    expect(daysBetween('2026-11-04', '2026-11-15')).toBe(11);
  });
  test('activeOn includes both ends and treats a null end as open', () => {
    expect(activeOn({ startDate: '2026-11-04', endDate: null }, '2026-11-04')).toBe(true);
    expect(activeOn({ startDate: '2025-01-01', endDate: '2026-11-04' }, '2026-11-04')).toBe(true);
    expect(activeOn({ startDate: '2025-01-01', endDate: '2026-11-03' }, '2026-11-04')).toBe(false);
    expect(activeOn({ startDate: '2026-11-05', endDate: null }, '2026-11-04')).toBe(false);
  });
  test('today is computed in Asia/Kolkata', () => {
    expect(todayInKolkata(new Date('2026-11-04T20:00:00Z'))).toBe('2026-11-05');
    expect(todayInKolkata(new Date('2026-11-04T10:00:00Z'))).toBe('2026-11-04');
  });
  test('display dates', () => {
    expect(fdate('2026-11-04')).toBe('04 Nov 2026');
    expect(fdate(null)).toBeNull();
  });
});

describe('stages', () => {
  test('five stages in sales order; only agreement_signed is contracted', () => {
    expect(STAGES).toEqual(['prospect', 'site_visit', 'loi', 'term_signed', 'agreement_signed']);
    expect(STAGE_LABEL.term_signed).toBe('Term sheet signed');
    expect(isContracted('term_signed')).toBe(false);
    expect(isContracted('agreement_signed')).toBe(true);
  });
});

describe('format', () => {
  test('rupees, lakhs, counts and percentages like the demo', () => {
    expect(inr(1234567)).toBe('₹12,34,567');
    expect(inr(-2500)).toBe('−₹2,500');
    expect(lakh(2637400)).toBe('₹26.4 L');
    expect(count(1608)).toBe('1,608');
    expect(pct(0.60417)).toBe('60.4%');
  });
  test('null stays null — never ₹0', () => {
    expect(inr(null)).toBeNull();
    expect(lakh(null)).toBeNull();
    expect(pct(null)).toBeNull();
  });
});

describe('demo fixture', () => {
  test('maps the demo seed into domain shapes', () => {
    expect(s.buildings).toHaveLength(4);
    expect(s.floors).toHaveLength(16);
    expect(s.agreements.find((a) => a.id === 'a1')!.stage).toBe('agreement_signed');
    expect(s.agreements.find((a) => a.id === 'a14')!.stage).toBe('term_signed');
    expect(f('f8')).toMatchObject({ buildingId: 'c2', leasable: true, rentableSeats: null });
    expect(s.leases.find((l) => l.id === 'e3')).toMatchObject({ rent: null, cam: 310000 });
  });
});

describe('compareFloorCodes', () => {
  test('keeps each building together, then floors in numeric order', () => {
    const codes = ['BLR01-F02', 'BLR001-F02', 'BLR01-F10', 'BLR001-F01', 'BLR01-F01', 'BLR01-FG'];
    expect([...codes].sort(compareFloorCodes)).toEqual(['BLR001-F01', 'BLR001-F02', 'BLR01-F01', 'BLR01-F02', 'BLR01-F10', 'BLR01-FG']);
  });
});

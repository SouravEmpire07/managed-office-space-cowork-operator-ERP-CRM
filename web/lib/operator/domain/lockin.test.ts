import { describe, expect, test } from 'vitest';
import { addMonthsClamped, lockinEndFrom } from './dates';

describe('addMonthsClamped (building lock-in end)', () => {
  test('plain months', () => {
    expect(addMonthsClamped('2026-06-01', 36)).toBe('2029-06-01');
    expect(addMonthsClamped('2026-11-15', 12)).toBe('2027-11-15');
  });
  test('clamps to the last day of a shorter month instead of rolling over', () => {
    expect(addMonthsClamped('2026-01-31', 1)).toBe('2026-02-28');
    expect(addMonthsClamped('2028-01-31', 1)).toBe('2028-02-29'); // leap year
    expect(addMonthsClamped('2026-05-31', 1)).toBe('2026-06-30');
  });
  test('crosses year boundaries', () => {
    expect(addMonthsClamped('2026-12-15', 1)).toBe('2027-01-15');
    expect(addMonthsClamped('2026-11-30', 15)).toBe('2028-02-29');
  });
  test('zero months is the start date', () => {
    expect(addMonthsClamped('2026-03-10', 0)).toBe('2026-03-10');
  });
});

describe('lockinEndFrom', () => {
  test('needs both a valid start date and a period', () => {
    expect(lockinEndFrom('2026-06-01', 36)).toBe('2029-06-01');
    expect(lockinEndFrom(null, 36)).toBeNull();
    expect(lockinEndFrom('2026-06-01', null)).toBeNull();
    expect(lockinEndFrom('2026-02-31', 12)).toBeNull();
  });
});

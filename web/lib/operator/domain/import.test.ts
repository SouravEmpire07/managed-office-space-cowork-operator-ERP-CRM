import { describe, expect, test } from 'vitest';
import golden from '../__golden__/golden.json';
import { demoSnapshot } from '../__fixtures__/demo';
import { SAMPLE_ROWS, parseDate, parseNum, parseSheet, validateImport } from './import';

describe('parsing cells', () => {
  test('dates are day-first, accept Excel serials and ISO, and flag garbage', () => {
    expect(parseDate('01-12-2026')).toBe('2026-12-01');
    expect(parseDate('1/2/2027')).toBe('2027-02-01');
    expect(parseDate(45658)).toBe('2025-01-01');
    expect(parseDate('2026-11-04')).toBe('2026-11-04');
    expect(parseDate('garbage')).toBe('bad');
    expect(parseDate('')).toBeNull();
  });
  test('impossible calendar dates are flagged instead of rolling over', () => {
    expect(parseDate('31-02-2026')).toBe('bad');
    expect(parseDate('2026-02-31')).toBe('bad');
    expect(parseDate('2026-13-01')).toBe('bad');
    expect(parseDate('29-02-2028')).toBe('2028-02-29');
  });
  test('numbers strip ₹, commas and spaces', () => {
    expect(parseNum('₹1,23,000')).toBe(123000);
    expect(parseNum(' 42 ')).toBe(42);
    expect(parseNum('twenty')).toBe('bad');
    expect(parseNum('')).toBeNull();
  });
});

describe('parseSheet', () => {
  test('finds the header below a title row, skips blanks, ignores unknown columns, keeps real row numbers', () => {
    const rows = parseSheet([
      ['Client sheet'],
      [],
      ['Centre Code', 'Client ID', 'Notes', 'WS Count'],
      ['BLR01', 'NWA', 'x', 10],
      [null, null, null, null],
      ['BLR02', 'KFT', '', 5],
    ]);
    expect(rows).toEqual([
      { code: 'BLR01', alias: 'NWA', ws: 10, excel: 4 },
      { code: 'BLR02', alias: 'KFT', ws: 5, excel: 6 },
    ]);
  });
  test('maps Account Manager and Sales Manager to the same field', () => {
    expect(parseSheet([['Centre Code', 'Sales Manager'], ['BLR01', 'Priya']])[0].manager).toBe('Priya');
    expect(parseSheet([['Centre Code', 'Account Manager'], ['BLR01', 'Arjun']])[0].manager).toBe('Arjun');
  });
  test('no header row → no rows', () => {
    expect(parseSheet([['a', 'b'], [1, 2]])).toEqual([]);
  });
});

describe('validateImport', () => {
  test('the demo sample sheet gives exactly the demo results', () => {
    for (const stage of ['signed', 'loi'] as const) {
      const got = validateImport(SAMPLE_ROWS, stage === 'signed' ? 'agreement_signed' : 'loi', demoSnapshot());
      const want = golden.imports.find((i) => i.stage === stage)!.rows;
      expect(got.map((r) => ({ excel: r.excel, findings: r.findings, status: r.status }))).toEqual(want);
    }
  });
  test('real Excel row numbers are kept when present', () => {
    const rows = validateImport([{ ...SAMPLE_ROWS[0], excel: 12 }], 'agreement_signed', demoSnapshot());
    expect(rows[0].excel).toBe(12);
  });
  test('a row rejected for capacity does not use up seats for later rows', () => {
    const huge = { ...SAMPLE_ROWS[0], alias: 'BIG', ws: 100000 };
    const small = { ...SAMPLE_ROWS[0], alias: 'SML', ws: 1 };
    const [a, b] = validateImport([huge, small], 'agreement_signed', demoSnapshot());
    expect(a.findings.some((f) => f.msg.includes('over capacity'))).toBe(true);
    expect(b.findings.some((f) => f.msg.includes('over capacity'))).toBe(false);
  });
  test('parsed rows carry resolved ids for the commit step', () => {
    const [r] = validateImport([SAMPLE_ROWS[0]], 'agreement_signed', demoSnapshot());
    expect(r.parsed).toMatchObject({ buildingId: 'c2', floorId: 'f7', clientId: null, alias: 'ZEN', workstations: 30, startDate: '2026-12-01' });
  });
});

import { describe, expect, test } from 'vitest';
import { demoSnapshot } from './__fixtures__/demo';
import { SAMPLE_ROWS, validateImport, type RawImportRow } from './domain/import';
import { canCommitSource, splitImportable } from './import-gate';

const one = (over: RawImportRow, stage: 'agreement_signed' | 'loi' = 'agreement_signed') =>
  validateImport([{ ...SAMPLE_ROWS[0], ...over }], stage, demoSnapshot());

describe('splitImportable', () => {
  test('an error row is left out by the preview itself, not listed as blocked', () => {
    const rows = one({ ws: 'twenty' });
    expect(rows[0].status).toBe('error');
    const s = splitImportable(rows, 'agreement_signed');
    expect(s.importable).toHaveLength(0);
    expect(s.blocked).toHaveLength(0);
  });

  test('a signed stage with no signed date is a warning in the preview but is blocked', () => {
    const rows = one({ signed: '' });
    expect(rows[0].status).toBe('warn');
    const s = splitImportable(rows, 'agreement_signed');
    expect(s.importable).toHaveLength(0);
    expect(s.blocked[0].reason).toBe('This stage needs an Agreement Signed Date.');
  });

  test('the same row is fine at an earlier stage', () => {
    expect(splitImportable(one({ signed: '' }, 'loi'), 'loi').importable).toHaveLength(1);
  });

  test('signed after start is blocked', () => {
    const s = splitImportable(one({ signed: '05-12-2026', start: '01-12-2026' }), 'agreement_signed');
    expect(s.blocked[0].reason).toBe('Agreement Signed Date is after the Start Date.');
  });

  test('negative amounts and a broker percentage above 100 are blocked', () => {
    expect(splitImportable(one({ notice: -3 }), 'agreement_signed').blocked[0].reason).toBe('Notice Period cannot be negative.');
    expect(splitImportable(one({ brokerPct: 50000 }), 'agreement_signed').blocked[0].reason).toBe('Broker Percentage cannot be more than 100.');
  });

  test('a clean row is importable', () => {
    const s = splitImportable(one({}), 'agreement_signed');
    expect(s.importable).toHaveLength(1);
    expect(s.blocked).toHaveLength(0);
  });
});

describe('canCommitSource', () => {
  test('a sample source can never be committed', () => {
    expect(canCommitSource({ sample: true })).toBe(false);
    expect(canCommitSource(null)).toBe(false);
    expect(canCommitSource({})).toBe(true);
    expect(canCommitSource({ sample: false })).toBe(true);
  });
});

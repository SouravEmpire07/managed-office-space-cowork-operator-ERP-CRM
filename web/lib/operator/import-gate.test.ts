import { describe, expect, test } from 'vitest';
import { demoSnapshot } from './__fixtures__/demo';
import { SAMPLE_ROWS, validateImport, type RawImportRow } from './domain/import';
import { ALREADY_IMPORTED, canCommitSource, seenNote, splitImportable } from './import-gate';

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

  test('a row that is already in the data (same client, stage, start, seats on the floor) is blocked, not doubled', () => {
    const s = demoSnapshot();
    const rowFor = (ws: number) => {
      // The first signed allocation whose floor still has room for the same seats again, so the
      // only thing wrong with the row is that it is already in the data.
      for (const al of s.allocations) {
        const a = s.agreements.find((x) => x.id === al.agreementId && x.stage === 'agreement_signed');
        if (!a) continue;
        const cl = s.clients.find((c) => c.id === a.clientId)!;
        const fl = s.floors.find((f) => f.id === al.floorId)!;
        const b = s.buildings.find((x) => x.id === fl.buildingId)!;
        const [y, m, d] = a.startDate.split('-');
        const raw = { ...SAMPLE_ROWS[0], code: b.code, alias: cl.alias, name: cl.name, floor: fl.label, ws: al.workstations + ws, start: `${d}-${m}-${y}`, signed: `${d}-${m}-${y}`, end: '' };
        const rows = validateImport([raw], 'agreement_signed', s);
        if (rows[0].status !== 'error') return rows;
      }
      throw new Error('no allocation with headroom in the fixture');
    };
    const same = rowFor(0);
    const split = splitImportable(same, 'agreement_signed', s);
    expect(split.importable).toHaveLength(0);
    expect(split.blocked[0].reason).toBe(ALREADY_IMPORTED);
    // Callers without the snapshot are unchanged; a different seat count is a new agreement.
    expect(splitImportable(same, 'agreement_signed').importable).toHaveLength(1);
    expect(splitImportable(rowFor(1), 'agreement_signed', s).blocked.some((x) => x.reason === ALREADY_IMPORTED)).toBe(false);
  });

  test('two sheet rows that the commit summed into one allocation are both blocked on re-import', () => {
    const s = demoSnapshot();
    // Find a signed allocation with an even seat count on a floor with headroom, then split it in two rows.
    for (const al of s.allocations) {
      const a = s.agreements.find((x) => x.id === al.agreementId && x.stage === 'agreement_signed');
      if (!a || al.workstations % 2) continue;
      const cl = s.clients.find((c) => c.id === a.clientId)!;
      const fl = s.floors.find((f) => f.id === al.floorId)!;
      const b = s.buildings.find((x) => x.id === fl.buildingId)!;
      const [y, m, d] = a.startDate.split('-');
      const half = { ...SAMPLE_ROWS[0], code: b.code, alias: cl.alias, name: cl.name, floor: fl.label, ws: al.workstations / 2, start: `${d}-${m}-${y}`, signed: `${d}-${m}-${y}`, end: '' };
      const rows = validateImport([half, { ...half }], 'agreement_signed', s);
      if (rows.some((r) => r.status === 'error')) continue;
      const split = splitImportable(rows, 'agreement_signed', s);
      expect(split.importable).toHaveLength(0);
      expect(split.blocked.map((x) => x.reason)).toEqual([ALREADY_IMPORTED, ALREADY_IMPORTED]);
      return;
    }
    throw new Error('no even allocation with headroom in the fixture');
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

describe('seenNote', () => {
  test('a file seen before that still has rows to import may continue', () => {
    expect(seenNote('25 Nov 2026', 3)).toBe('Already imported on 25 Nov 2026. You can still continue.');
  });

  test('with nothing left to import it does not offer to continue', () => {
    const note = seenNote('25 Nov 2026', 0);
    expect(note).toBe('Already imported on 25 Nov 2026. Nothing in it is left to import.');
    expect(note).not.toContain('continue');
  });
});

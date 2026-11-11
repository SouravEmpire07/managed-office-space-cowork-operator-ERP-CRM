import { describe, expect, test } from 'vitest';
import golden from './golden.json';
import seed from './seed.json';

/**
 * Sanity checks on the golden files produced by `pnpm golden`
 * (scripts/operator-golden.mjs runs the demo's own code). If these fail,
 * regenerate — never hand-edit golden.json.
 */
describe('golden files', () => {
  test('seed is the demo seed', () => {
    expect(seed.centres.map((c) => c.code)).toEqual(['BLR01', 'BLR02', 'HYD01', 'PUN01']);
    expect(seed.floors).toHaveLength(16);
    expect(seed.agreements).toHaveLength(14);
    expect(seed.allocations).toHaveLength(20);
  });

  test('every scenario has every page', () => {
    expect(golden.scenarios).toHaveLength(18);
    for (const s of golden.scenarios) {
      const buildings = s.pages.find((p) => p.page === 'buildings');
      expect(buildings, s.key).toBeDefined();
      expect(buildings!.tables.map((t) => t.id)).toContain('buildings');
    }
  });

  test('styled stat values are captured (overview has 7 stats)', () => {
    const ov = golden.scenarios
      .find((s) => s.key === '2026-11-04|all')!
      .pages.find((p) => p.page === 'overview')!;
    expect(ov.stats).toHaveLength(7);
  });

  test('stage-filtered scenario changes the pipeline table', () => {
    const rows = (k: string) =>
      golden.scenarios
        .find((s) => s.key === k)!
        .pages.find((p) => p.page === 'reports' && p.tab === 'pipe')!
        .tables[0].rows.length;
    expect(rows('2026-11-04|signed')).not.toEqual(rows('2026-11-04|pipe'));
  });

  test('import sample flags the unknown centre', () => {
    const r = golden.imports.find((i) => i.stage === 'signed')!.rows.find((x) => x.excel === 7)!;
    expect(r.status).toBe('error');
    expect(r.findings[0].msg).toBe('Centre Code BLR09 is not in your data.');
  });
});

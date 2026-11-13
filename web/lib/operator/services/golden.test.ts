import { describe, expect, test } from 'vitest';
import golden from '../__golden__/golden.json';
import { fromGoldenFilters, matchesDemoDisplay, renderGoldenPage, toGoldenTable } from '../__golden__/harness';
import { normaliseGoldenTable, type GoldenTable } from '../__golden__/normalise';
import { demoSnapshot } from '../__fixtures__/demo';
import { parseFilters } from '../filters';
import type { Snapshot } from '../domain/types';
import { statKey } from './table';
import { agreementsView } from './agreements';
import { buildingView } from './building';
import { buildingsView } from './buildings';
import { clientsView } from './clients';
import { financeView } from './finance';
import { overviewView } from './overview';
import { qualityView } from './quality';
import { reportsView } from './reports';
import { trackerView } from './tracker';

/**
 * Every figure on every screen equals the demo's own output, for 3 as-of dates × 6 filter
 * combinations. Values only: copy, labels and headers are free to follow the owner's rules.
 */
const snapshot = demoSnapshot();

describe.each(golden.scenarios)('$key', (sc) => {
  const f = fromGoldenFilters(sc);
  test.each(sc.pages.map((p) => ({ ...p, name: `${p.page}${p.arg ? `:${p.arg}` : ''}${p.tab ? `#${p.tab}` : ''}` })))('$name', (pg) => {
    const v = renderGoldenPage(pg, snapshot, f);
    const want = (pg.tables as GoldenTable[]).map(normaliseGoldenTable).map(({ id, rows, foot }) => ({ id, rows, foot }));
    expect(v.tables.map(toGoldenTable)).toEqual(want);
    for (const g of pg.stats) {
      const st = v.stats.find((x) => x.key === statKey(g.label));
      expect(st, `stat "${g.label}" missing`).toBeDefined();
      expect(matchesDemoDisplay(st!, g.value), `stat "${g.label}": got ${JSON.stringify(st!.value)}, demo shows ${g.value}`).toBe(true);
    }
  });
});

test('no non-finite numbers on an empty snapshot', () => {
  const empty: Snapshot = { buildings: [], floors: [], clients: [], agreements: [], allocations: [], leases: [], costs: [], charges: [] };
  const f = parseFilters({}, empty, '2026-11-04');
  const views = [
    overviewView(empty, f), buildingsView(empty, f), clientsView(empty, f), agreementsView(empty, f),
    ...(['overview', 'pnl', 'unit', 'cash', 'forecast'] as const).map((t) => financeView(empty, f, t)),
    ...(['fin', 'occ', 'pipe'] as const).map((t) => reportsView(empty, f, t)),
    trackerView(empty, f), qualityView(empty, f),
  ];
  for (const v of views) expect(JSON.stringify(v)).not.toMatch(/NaN|Infinity/);
});

test('no stat subtitle ever prints a raw "null" or "undefined" (a building with costs but no revenue)', () => {
  const s = demoSnapshot();
  const f = parseFilters({}, s, '2026-11-04');
  for (const b of s.buildings) {
    const bare = { ...s, agreements: [], allocations: [], charges: [] };
    const v = buildingView(bare, f, b.id, 'floors');
    for (const st of v?.stats ?? []) expect(`${st.label}: ${st.sub ?? ''}`).not.toMatch(/null|undefined/);
  }
});

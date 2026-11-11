/**
 * Test-only glue between golden.json (the demo's own output) and the Workspace services.
 * Lives under __golden__ so no production module depends on it.
 */
import { count, inr, lakh, NOT_AVAILABLE, pct } from '../domain/format';
import { STAGES } from '../domain/stages';
import type { Snapshot, Stage } from '../domain/types';
import type { Filters } from '../filters';
import { agreementsView, agreementView } from '../services/agreements';
import { type BuildingTab, buildingView } from '../services/building';
import { buildingsView } from '../services/buildings';
import { clientsView, clientView } from '../services/clients';
import { type FinanceTab, financeView } from '../services/finance';
import { overviewView } from '../services/overview';
import { qualityView } from '../services/quality';
import { type ReportsTab, reportsView } from '../services/reports';
import { trackerView } from '../services/tracker';
import { rawValue, type Stat, type Table } from '../services/table';
import { stageFromDemo } from '../__fixtures__/demo';

export type GoldenScenario = {
  key: string;
  asOf: string;
  filters: { city: string; centre: string; stages: string[]; q: string };
};
export type GoldenPage = { page: string; arg: string | null; tab: string | null };

export function fromGoldenFilters(sc: GoldenScenario): Filters {
  const wanted = sc.filters.stages.map(stageFromDemo);
  return {
    asOf: sc.asOf,
    city: sc.filters.city || null,
    buildingId: sc.filters.centre || null,
    stages: STAGES.filter((st) => wanted.includes(st)) as Stage[],
    q: sc.filters.q,
  };
}

type View = { stats: Stat[]; tables: Table[] };
type Renderer = (s: Snapshot, f: Filters, arg: string | null, tab: string | null) => View | null;

/** Demo page name → service. Grows as pages are ported. */
export const RENDERERS: Record<string, Renderer> = {
  overview: (s, f) => overviewView(s, f),
  buildings: (s, f) => buildingsView(s, f),
  building: (s, f, arg, tab) => buildingView(s, f, arg!, (tab ?? 'floors') as BuildingTab),
  clients: (s, f) => clientsView(s, f),
  client: (s, f, arg) => clientView(s, f, arg!),
  agreements: (s, f) => agreementsView(s, f),
  agreement: (s, f, arg) => agreementView(s, f, arg!),
  finance: (s, f, _arg, tab) => financeView(s, f, (tab ?? 'overview') as FinanceTab),
  reports: (s, f, _arg, tab) => reportsView(s, f, (tab ?? 'fin') as ReportsTab),
  tracker: (s, f) => trackerView(s, f),
  quality: (s, f) => qualityView(s, f),
};

export function renderGoldenPage(pg: GoldenPage, s: Snapshot, f: Filters): View {
  const r = RENDERERS[pg.page];
  if (!r) throw new Error(`page not ported: ${pg.page}`);
  const v = r(s, f, pg.arg, pg.tab);
  if (!v) throw new Error(`no view for ${pg.page}:${pg.arg}`);
  return v;
}

export function toGoldenTable(t: Table) {
  return {
    id: t.id,
    rows: t.rows.map((r) => r.cells.map(rawValue)),
    foot: t.foot ? t.foot.map(rawValue) : null,
  };
}

/** True when the demo's own formatting of our value equals the golden display string. */
export function matchesDemoDisplay(st: Stat, golden: string): boolean {
  if (st.value == null) return golden === NOT_AVAILABLE;
  const v = st.value;
  const candidates: (string | null)[] =
    typeof v === 'string' ? [v]
      : st.kind === 'money' ? [lakh(v), inr(v)]
        : st.kind === 'pct' ? [pct(v)]
          : [count(v), String(v)];
  return candidates.includes(golden);
}

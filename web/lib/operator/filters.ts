import { fdate, isIsoDate } from './domain/dates';
import { STAGES, STAGE_LABEL, isStage } from './domain/stages';
import type { Building, Snapshot, Stage } from './domain/types';

/**
 * The Workspace filter bar's state, carried in the URL so every screen and export reads
 * the same filters: `?as_of=&city=&building=&stages=&q=`. Invalid values fall back to
 * defaults — a hand-edited URL can never throw.
 */
export type Filters = {
  asOf: string;
  city: string | null;
  buildingId: string | null;
  stages: Stage[];
  q: string;
};

export const FILTER_KEYS = ['as_of', 'city', 'building', 'stages', 'q'] as const;

type Params = Record<string, string | string[] | undefined>;
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/** Only the buildings are needed, so the filter bar can parse the URL in the browser too. */
export function parseFilters(sp: Params, s: Pick<Snapshot, 'buildings'>, today: string): Filters {
  const asOf = first(sp.as_of);
  const city = first(sp.city);
  const building = first(sp.building);
  const requested = (first(sp.stages) ?? '').split(',').map((x) => x.trim()).filter(isStage);
  return {
    asOf: isIsoDate(asOf) ? asOf : today,
    city: city && s.buildings.some((b) => b.city === city) ? city : null,
    buildingId: building && s.buildings.some((b) => b.id === building) ? building : null,
    stages: requested.length ? STAGES.filter((st) => requested.includes(st)) : [...STAGES],
    q: (first(sp.q) ?? '').trim(),
  };
}

/** Query string (without `?`) for the filters, leaving out every default. */
export function serialiseFilters(f: Filters, today: string): string {
  const p = new URLSearchParams();
  if (f.asOf !== today) p.set('as_of', f.asOf);
  if (f.city) p.set('city', f.city);
  if (f.buildingId) p.set('building', f.buildingId);
  if (f.stages.length !== STAGES.length) p.set('stages', f.stages.join(','));
  if (f.q) p.set('q', f.q);
  return p.toString();
}

/** Buildings the city/building filters let through. Demo: `fCentres`. */
export function filteredBuildings(s: Pick<Snapshot, 'buildings'>, f: Filters): Building[] {
  return s.buildings.filter((b) => (!f.city || b.city === f.city) && (!f.buildingId || b.id === f.buildingId));
}

/** The filter description written at the top of every exported file. Demo: `filterText`. */
export function filterLine(f: Filters, s: Pick<Snapshot, 'buildings'>, screen: FilterControls): string {
  // Only the filters this screen APPLIES (the same set the bar shows): a filter carried over in
  // the URL from another screen must not appear on a page or export header that ignores it.
  const has = (c: FilterControl) => screen.controls.has(c);
  const building = f.buildingId ? s.buildings.find((b) => b.id === f.buildingId)?.code ?? 'All' : 'All';
  const stages = f.stages.map((st) => STAGE_LABEL[st]).join(', ');
  const parts = [`As of ${fdate(f.asOf)}`];
  if (has('place')) parts.push(`City: ${f.city || 'All'}`, `Building: ${building}`);
  if (has('stages')) parts.push(`Stages: ${stages || 'none'}`);
  if (has('search') && f.q) parts.push(`Search: "${f.q}"`);
  return parts.join(' · ');
}

/** The filter-bar controls a screen actually uses. */
export type FilterControl = 'asOf' | 'place' | 'stages' | 'search';
export type FilterControls = { controls: ReadonlySet<FilterControl>; searchHint: string };

/**
 * Which filter-bar controls to show on a Workspace screen. A control is shown ONLY where the
 * screen's view reads that filter (see lib/operator/services/*), so nothing on screen is inert:
 * e.g. a single building's page ignores city/building/stages, finance P&L ignores stages, and
 * Excel import / settings / the requirements map read no filters at all. Keep this in step with
 * the services when a view starts or stops reading a filter. `place` = city + building.
 */
// Mirrors FINANCE_TABS / REPORT_TABS in the services (kept here so filters.ts stays a leaf module).
const FINANCE_TABS: readonly string[] = ['overview', 'pnl', 'unit', 'cash', 'forecast'];
const REPORT_TABS: readonly string[] = ['fin', 'occ', 'pipe'];

export function filterControlsFor(pathname: string, tab: string | null): FilterControls {
  const path = pathname.replace(/\/+$/, '');
  const root = path.indexOf('/admin/workspace');
  const rest = root === -1 ? path : path.slice(root + '/admin/workspace'.length);
  const [section = '', id] = rest.split('/').filter(Boolean);
  const set = (...c: FilterControl[]) => new Set<FilterControl>(c);
  const out = (controls: Set<FilterControl>, searchHint = '') => ({ controls, searchHint });

  switch (section) {
    case '': return out(set('asOf', 'place'));
    case 'buildings': return id ? out(set('asOf')) : out(set('asOf', 'place', 'search'), 'Search buildings, cities');
    case 'clients': return id ? out(set('asOf', 'stages')) : out(set('asOf', 'place', 'stages', 'search'), 'Search clients, industries, managers');
    case 'agreements': return id ? out(set('asOf')) : out(set('asOf', 'place', 'stages', 'search'), 'Search clients, managers');
    case 'finance': {
      // An unknown ?tab falls back to the first tab, exactly as the page does (tabOf).
      const t = tab && FINANCE_TABS.includes(tab) ? tab : 'overview';
      return out(t === 'overview' || t === 'forecast' ? set('asOf', 'place', 'stages') : set('asOf', 'place'));
    }
    case 'reports': {
      const t = tab && REPORT_TABS.includes(tab) ? tab : 'fin';
      return out(t === 'pipe' ? set('asOf', 'stages') : set('asOf', 'place'));
    }
    case 'tracker': return out(set('asOf', 'place'));
    case 'quality': return out(set('asOf'));
    default: return out(set()); // import, settings, reqs
  }
}

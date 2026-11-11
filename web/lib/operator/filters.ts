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
export function filterLine(f: Filters, s: Pick<Snapshot, 'buildings'>): string {
  const building = f.buildingId ? s.buildings.find((b) => b.id === f.buildingId)?.code ?? 'All' : 'All';
  const stages = f.stages.map((st) => STAGE_LABEL[st]).join(', ');
  const search = f.q ? ` · Search: "${f.q}"` : '';
  return `As of ${fdate(f.asOf)} · City: ${f.city || 'All'} · Building: ${building} · Stages: ${stages || 'none'}${search}`;
}

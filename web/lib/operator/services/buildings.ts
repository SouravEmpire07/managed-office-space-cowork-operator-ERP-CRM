import { buildingStats } from '../domain/capacity';
import { lockinStatusOf } from '../domain/finance';
import type { Snapshot } from '../domain/types';
import { type Filters, filteredBuildings } from '../filters';
import { routes } from '../routes';
import { num, pct, type Stat, type Table, text } from './table';

/** Buildings list. Demo: `P.buildings`. (The building profile lives in ./building.ts.) */

export type BuildingsView = { stats: Stat[]; tables: Table[] };

export function buildingsView(s: Snapshot, f: Filters): BuildingsView {
  const dt = f.asOf;
  const q = f.q.toLowerCase();
  const cs = filteredBuildings(s, f).filter((b) => !q || `${b.code} ${b.name} ${b.city}`.toLowerCase().includes(q));
  const table: Table = {
    id: 'buildings',
    title: 'Buildings',
    headers: [
      { label: 'Code' }, { label: 'Building' }, { label: 'City' }, { label: 'Micro-market' }, { label: 'Lock-in' },
      { label: 'Area (sq ft)', numeric: true }, { label: 'Floors', numeric: true }, { label: 'Leasable floors', numeric: true },
      { label: 'Billable seats', numeric: true }, { label: 'Occupied', numeric: true }, { label: 'Committed', numeric: true },
      { label: 'Pipeline', numeric: true }, { label: 'Available', numeric: true }, { label: 'Occupancy', numeric: true },
    ],
    rows: cs.map((b) => {
      const st = buildingStats(s, b, dt);
      return {
        href: routes.building(b.id),
        cells: [
          text(b.code), text(b.name), text(b.city), text(b.microMarket), text(lockinStatusOf(s, b, dt)),
          num(b.totalArea), num(st.floors), num(st.leasable), num(st.rent || null), num(st.occValid),
          num(st.com), num(st.pipe), num(st.available), pct(st.occPct),
        ],
      };
    }),
    foot: null,
  };
  return { stats: [], tables: [table] };
}

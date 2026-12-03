import { attribution } from '../domain/attribution';
import { type BuildingStats, buildingStats } from '../domain/capacity';
import { buildingFinance } from '../domain/finance';
import { lakh, NOT_AVAILABLE, pct as pctf } from '../domain/format';
import { dataIssues } from '../domain/quality';
import type { Building, Snapshot } from '../domain/types';
import { type Filters, filteredBuildings } from '../filters';
import { type Stat, stat, type Table } from './table';
import { type LinkedEvent, trackerEvents } from './tracker';

/** Overview: key figures, occupancy by building, and what needs attention. Demo: `P.overview`. */

export type OverviewView = {
  stats: Stat[];
  tables: Table[];
  byBuilding: { building: Building; stats: BuildingStats }[];
  attention: { events: LinkedEvent[]; errors: number; warnings: number };
};

export function overviewView(s: Snapshot, f: Filters): OverviewView {
  const dt = f.asOf;
  const cs = filteredBuildings(s, f);
  const att = attribution(s, dt);
  let rent = 0;
  let occ = 0;
  let com = 0;
  let pipe = 0;
  let floors = 0;
  let leasable = 0;
  let valid = 0;
  const byBuilding = cs.map((building) => {
    const st = buildingStats(s, building, dt);
    rent += st.rent;
    occ += st.occValid;
    com += st.com;
    pipe += st.pipe;
    floors += st.floors;
    leasable += st.leasable;
    valid += st.validN;
    return { building, stats: st };
  });
  const fins = cs.map((b) => buildingFinance(s, b, dt, att));
  const rev = fins.reduce((sum, x) => sum + x.rev, 0);
  const pot = fins.reduce((sum, x) => sum + (x.potential || 0), 0);
  const excluded = leasable - valid;
  const plural = (n: number) => (n === 1 ? '' : 's');
  const issues = dataIssues(s, dt);
  return {
    stats: [
      stat('Buildings', 'num', cs.length, { sub: `${floors} floors · ${leasable} leasable` }),
      stat('Billable seats', 'num', rent, { sub: `on ${valid} floor${plural(valid)} with capacity data` }),
      stat('Occupied', 'num', occ, { tone: 'occ', sub: rent ? `${pctf(occ / rent)} of rentable` : NOT_AVAILABLE }),
      stat('Future committed', 'num', com, { tone: 'com', sub: 'signed, starts later' }),
      stat('Pipeline', 'num', pipe, { tone: 'pipe', sub: 'not contracted' }),
      stat('Available now', 'num', rent ? Math.max(rent - occ, 0) : null, {
        sub: excluded ? `${excluded} floor${plural(excluded)} excluded, no capacity` : 'all leasable floors counted',
      }),
      stat('Monthly revenue', 'money', rev, {
        sub: `seats, parking and charges${pot ? ` · ${pctf(rev / pot)} of ${lakh(pot)} target` : ''}`,
      }),
    ],
    tables: [],
    byBuilding,
    attention: {
      // Same events, filter and links as the Lease tracker: only the buildings on screen.
      events: trackerEvents(s, f).filter((e) => e.days >= 0 && e.days <= 90).slice(0, 5),
      errors: issues.filter((i) => i.sev === 'bad').length,
      warnings: issues.filter((i) => i.sev === 'warn').length,
    },
  };
}

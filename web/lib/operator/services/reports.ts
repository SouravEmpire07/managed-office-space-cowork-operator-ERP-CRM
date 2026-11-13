import { attribution, monthlyValue } from '../domain/attribution';
import { floorStats } from '../domain/capacity';
import { floorCode } from '../domain/codes';
import { type BuildingFinance, buildingFinance } from '../domain/finance';
import { pct as pctf } from '../domain/format';
import { byId } from '../domain/lookup';
import { STAGE_LABEL } from '../domain/stages';
import type { Building, Snapshot } from '../domain/types';
import { type Filters, filteredBuildings } from '../filters';
import { routes } from '../routes';
import { blank, type Cell, date, money, num, pct, rawValue, type Stat, stat, type Table, text } from './table';

/** Reports and exports: building financials, occupancy by floor, committed and pipeline. Demo: `P.reports`. */

export type ReportsTab = 'fin' | 'occ' | 'pipe';
export const REPORT_TABS: readonly ReportsTab[] = ['fin', 'occ', 'pipe'];

export type ReportsView = {
  stats: Stat[];
  tables: Table[];
  /** Where each building's revenue goes (fin tab). */
  breakdown: { building: Building; fin: BuildingFinance }[];
};

const sumOrNull = (xs: (number | null)[]) => (xs.some((x) => x == null) ? null : xs.reduce<number>((sum, x) => sum + (x as number), 0));
/** The demo totals the *exported* (rounded) values of a column. */
const colSum = (rows: Table['rows'], k: number) =>
  rows.reduce((sum, r) => { const v = rawValue(r.cells[k]); return sum + (typeof v === 'number' ? v : 0); }, 0);

export function reportsView(s: Snapshot, f: Filters, tab: ReportsTab): ReportsView {
  const dt = f.asOf;
  const cs = filteredBuildings(s, f);
  const att = attribution(s, dt);
  const fins = cs.map((b) => ({ building: b, fin: buildingFinance(s, b, dt, att) }));

  if (tab === 'fin') {
    const tr = fins.reduce((sum, x) => sum + x.fin.rev, 0);
    const tc = fins.reduce((sum, x) => sum + x.fin.otherRev, 0);
    const tl = sumOrNull(fins.map((x) => x.fin.land));
    const to = sumOrNull(fins.map((x) => x.fin.op));
    const tco = sumOrNull(fins.map((x) => x.fin.contrib));
    const known = fins.filter((x) => x.fin.contrib != null);
    const kc = known.reduce((sum, x) => sum + (x.fin.contrib as number), 0);
    const kr = known.reduce((sum, x) => sum + x.fin.rev, 0);
    const why = (w: string | null): Cell => (w ? text(w) : blank());
    return {
      stats: [
        stat('Revenue / month', 'money', tr, { sub: 'seats, parking and charges' }),
        stat('Landlord rent, CAM and parking', 'money', tl, { sub: `${fins.filter((x) => x.fin.land != null).length} of ${fins.length} buildings recorded` }),
        stat('Operating costs', 'money', to, { sub: `${fins.filter((x) => x.fin.op != null).length} of ${fins.length} buildings recorded` }),
        stat('Profit from buildings with full data', 'money', known.length ? kc : null, {
          sub: `${known.length} of ${fins.length} buildings${kr ? ` · ${pctf(kc / kr)} margin` : ''}`,
        }),
      ],
      tables: [{
        id: 'fin',
        title: 'Building financials',
        headers: [
          { label: 'Building' }, { label: 'City' }, { label: 'Revenue / month', numeric: true }, { label: 'of which parking and charges', numeric: true },
          { label: 'Landlord rent, CAM and parking', numeric: true }, { label: 'Operating costs', numeric: true }, { label: 'Contribution', numeric: true },
          { label: 'Margin', numeric: true }, { label: 'Why not available' },
        ],
        rows: fins.map(({ building: b, fin }) => ({
          href: routes.building(b.id),
          cells: [text(b.name), text(b.city), money(fin.rev), money(fin.otherRev), money(fin.land), money(fin.op), money(fin.contrib), pct(fin.margin), why(fin.contribWhy)],
        })),
        foot: [
          text('Total'), blank(), money(tr), money(tc), money(tl), money(to), money(tco), pct(tco != null && tr ? tco / tr : null),
          why(tco == null ? 'Total needs every building complete' : null),
        ],
      }],
      breakdown: fins,
    };
  }

  if (tab === 'occ') {
    const rows: Table['rows'] = [];
    for (const b of cs) {
      for (const fl of s.floors.filter((x) => x.buildingId === b.id).sort((p, q) => (p.level ?? 0) - (q.level ?? 0))) {
        const st = floorStats(s, fl, dt);
        rows.push({
          href: routes.building(b.id),
          cells: [
            text(b.code), text(floorCode(b, fl)), text(fl.type), num(st.rentable), num(st.occ), num(st.com), num(st.pipe),
            num(st.available), num(st.free), pct(st.occPct), money(att.floorRev[fl.id] || 0),
          ],
        });
      }
    }
    const rentSum = colSum(rows, 3);
    const occOnValid = rows.filter((r) => typeof rawValue(r.cells[3]) === 'number').reduce((sum, r) => sum + (rawValue(r.cells[4]) as number), 0);
    return {
      stats: [],
      tables: [{
        id: 'occ',
        title: 'Occupancy by floor',
        headers: [
          { label: 'Building' }, { label: 'Floor' }, { label: 'Type' }, { label: 'Billable seats', numeric: true }, { label: 'Occupied', numeric: true },
          { label: 'Committed', numeric: true }, { label: 'Pipeline', numeric: true }, { label: 'Available', numeric: true },
          { label: 'Free to sell', numeric: true }, { label: 'Occupancy', numeric: true }, { label: 'Revenue / month', numeric: true },
        ],
        rows,
        foot: [
          text('Total'), blank(), blank(), num(rentSum), num(colSum(rows, 4)), num(colSum(rows, 5)), num(colSum(rows, 6)),
          num(colSum(rows, 7)), num(colSum(rows, 8)), pct(rentSum ? occOnValid / rentSum : null), money(colSum(rows, 10)),
        ],
      }],
      breakdown: fins,
    };
  }

  const committed = s.agreements.filter((a) => a.stage === 'agreement_signed' && a.startDate > dt);
  const pipeline = s.agreements.filter((a) => a.stage !== 'agreement_signed' && f.stages.includes(a.stage));
  const rows: Table['rows'] = [...committed, ...pipeline].map((a) => ({
    href: routes.agreement(a.id),
    cells: [
      text(byId(s.clients, a.clientId)?.name),
      text(a.stage === 'agreement_signed' ? 'Agreement signed (starts later)' : STAGE_LABEL[a.stage]),
      date(a.startDate), num(a.workstations), money(monthlyValue(a)),
    ],
  }));
  return {
    stats: [],
    tables: [{
      id: 'pipe',
      title: 'Committed and pipeline',
      headers: [{ label: 'Client' }, { label: 'Stage' }, { label: 'Start' }, { label: 'Seats', numeric: true }, { label: 'Monthly value', numeric: true }],
      rows,
      foot: [text('Total'), blank(), blank(), num(colSum(rows, 3)), money(colSum(rows, 4))],
    }],
    breakdown: fins,
  };
}

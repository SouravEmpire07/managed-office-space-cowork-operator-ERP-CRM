import { monthlyValue } from '../domain/attribution';
import { addMonths, lockinEndFrom } from '../domain/dates';
import { type FinanceData, financeData } from '../domain/finance';
import { lakh, pct as pctf } from '../domain/format';
import { byId } from '../domain/lookup';
import type { Snapshot } from '../domain/types';
import { type Filters, filteredBuildings } from '../filters';
import { routes } from '../routes';
import { blank, type Cell, date, decimal, money, pct, rawValue, type Stat, stat, type Table, text } from './table';

/**
 * Finance: key figures, profit and loss, unit economics, deposits and brokerage, and the
 * 12-month forecast. Demo: `P.finance` (tables fin-pnl, fin-unit, fin-cash, fin-fc).
 */

export type FinanceTab = 'overview' | 'pnl' | 'unit' | 'cash' | 'forecast';
export const FINANCE_TABS: readonly FinanceTab[] = ['overview', 'pnl', 'unit', 'cash', 'forecast'];

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export type FinanceView = {
  stats: Stat[];
  tables: Table[];
  data: FinanceData;
  /** Revenue mix (seats, parking, other charges) and cost breakdown by category. */
  mix: { label: string; value: number }[];
  costBreakdown: { label: string; value: number }[];
  forecast: FinanceData['proj'];
};

/** Sum of a column's exported (rounded) values; null if any cell isn't a number. Demo: `tsum`. */
const tsum = (rows: Table['rows'], k: number): number | null => {
  const vs = rows.map((r) => rawValue(r.cells[k]));
  return vs.some((v) => typeof v !== 'number') ? null : (vs as number[]).reduce((a, b) => a + b, 0);
};
const numSum = (rows: Table['rows'], k: number) =>
  rows.reduce((sum, r) => { const v = rawValue(r.cells[k]); return sum + (typeof v === 'number' ? v : 0); }, 0);

function nextEscalation(start: string, end: string | null, asOf: string): string | null {
  let x = addMonths(start, 12);
  while (x <= asOf) x = addMonths(x, 12);
  return !end || x <= end ? x : null;
}

export function financeView(s: Snapshot, f: Filters, tab: FinanceTab): FinanceView {
  const dt = f.asOf;
  const F = financeData(s, filteredBuildings(s, f), dt, f.stages);
  const gaps = F.rows.filter((r) => r.totalCost == null).map((r) => r.building.code);
  const stats = [
    stat('Monthly revenue', 'money', F.rev, { sub: `${lakh(F.rev * 12)} a year at this rate` }),
    stat('Target revenue', 'money', F.target ? F.target : null, {
      sub: F.target ? `${pctf(F.rev / F.target)} achieved · gap ${lakh(Math.max(F.target - F.rev, 0))}` : null,
    }),
    stat('Monthly costs', 'money', F.known.length ? F.costKnown : null, {
      sub: gaps.length ? `excludes ${gaps.join(', ')} (data missing)` : 'all buildings complete',
    }),
    stat('Contribution', 'money', F.known.length ? F.contribKnown : null, {
      tone: F.contribKnown < 0 ? 'risk' : 'occ',
      sub: `${F.revKnown ? `${pctf(F.contribKnown / F.revKnown)} margin · ` : ''}${F.known.length} of ${F.rows.length} buildings`,
    }),
    stat('Security deposits held', 'money', F.deposits, {
      sub: `${F.signedNow.filter((a) => a.deposit != null).length} of ${F.signedNow.length} agreements in force`,
    }),
    stat('Revenue up for renewal', 'money', F.riskVal, {
      tone: F.riskVal ? 'risk' : null,
      sub: `${F.atRisk.length} agreement${F.atRisk.length === 1 ? '' : 's'} ending or out of lock-in in 90 days`,
    }),
  ];
  const tables: Table[] = [];

  if (tab === 'pnl') {
    const rows: Table['rows'] = F.rows.map((r) => ({
      href: routes.building(r.building.id),
      cells: [
        text(r.building.name), money(r.fin.rev), money(r.fin.potential), pct(r.fin.potential ? r.fin.rev / r.fin.potential : null),
        money(r.cost.rent), money(r.cost.cam), money(r.cost.parking), money(r.cost.opsTotal),
        money(r.totalCost), money(r.fin.contrib), pct(r.fin.margin),
      ],
    }));
    const tr = numSum(rows, 1);
    const t2 = tsum(rows, 2);
    const t9 = tsum(rows, 9);
    tables.push({
      id: 'fin-pnl',
      title: 'Profit and loss by building',
      headers: [
        { label: 'Building' }, { label: 'Revenue', numeric: true }, { label: 'Target revenue', numeric: true }, { label: '% of target', numeric: true },
        { label: 'Landlord rent', numeric: true }, { label: 'CAM', numeric: true }, { label: 'Parking cost', numeric: true },
        { label: 'Operating costs', numeric: true }, { label: 'Total costs', numeric: true }, { label: 'Contribution', numeric: true }, { label: 'Margin', numeric: true },
      ],
      rows,
      foot: [
        text('Total'), money(tr), money(t2), pct(t2 ? tr / t2 : null), money(tsum(rows, 4)), money(tsum(rows, 5)), money(tsum(rows, 6)),
        money(tsum(rows, 7)), money(tsum(rows, 8)), money(t9), pct(t9 != null && tr ? t9 / tr : null),
      ],
    });
  } else if (tab === 'unit') {
    tables.push({
      id: 'fin-unit',
      title: 'Unit economics',
      headers: [
        { label: 'Building' }, { label: 'Avg price / seat', numeric: true }, { label: 'Target price / seat', numeric: true },
        { label: 'Price vs target', numeric: true }, { label: 'Revenue / occupied seat', numeric: true }, { label: 'Cost / rentable seat', numeric: true },
        { label: 'Rent / sq ft', numeric: true }, { label: 'Occupancy', numeric: true }, { label: 'Break-even occupancy', numeric: true }, { label: 'Headroom over break-even', numeric: true },
      ],
      rows: F.rows.map((r) => {
        const headroom = r.breakeven != null && r.stats.occPct != null ? r.stats.occPct - r.breakeven : null;
        return {
          href: routes.building(r.building.id),
          cells: [
            text(r.building.name), money(r.price.value), money(r.building.targetPrice),
            pct(r.price.value && r.building.targetPrice ? r.price.value / r.building.targetPrice : null),
            money(r.revPerOcc), money(r.costPerSeat), decimal(r.rentSqft), pct(r.stats.occPct), pct(r.breakeven), pct(headroom),
          ],
        };
      }),
      foot: null,
    });
  } else if (tab === 'cash') {
    const rows: Table['rows'] = F.signedNow.map((a) => {
      const v = monthlyValue(a);
      const bl = [...new Set(s.allocations.filter((x) => x.agreementId === a.id).map((x) => byId(s.buildings, byId(s.floors, x.floorId)!.buildingId)!.code))].join(' + ');
      const ne = a.escalationPct ? nextEscalation(a.startDate, a.endDate, dt) : null;
      return {
        href: routes.agreement(a.id),
        cells: [
          text(byId(s.clients, a.clientId)?.name), text(bl), money(v), money(a.deposit),
          decimal(a.deposit != null && v ? a.deposit / v : null), decimal(a.escalationPct), date(ne),
          date(a.lockinMonths ? lockinEndFrom(a.startDate, a.lockinMonths) : null), text(a.broker),
          money(a.broker && a.brokerPct && v ? (v * 12 * a.brokerPct) / 100 : null),
        ],
      };
    });
    tables.push({
      id: 'fin-cash',
      title: 'Deposits, escalations and brokerage',
      headers: [
        { label: 'Client' }, { label: 'Buildings' }, { label: 'Monthly value', numeric: true }, { label: 'Security deposit', numeric: true },
        { label: 'Deposit (months of rent)', numeric: true }, { label: 'Escalation (%)', numeric: true }, { label: 'Next escalation' }, { label: 'Lock-in ends' },
        { label: 'Broker' }, { label: 'Broker fee (est.)', numeric: true },
      ],
      rows,
      foot: [text('Total'), blank(), money(numSum(rows, 2)), money(numSum(rows, 3)), blank(), blank(), blank(), blank(), blank(), money(numSum(rows, 9))],
    });
  } else if (tab === 'forecast') {
    const sum = (k: 'rev' | 'pipe' | 'cost' | 'contrib' | 'revC') => F.proj.reduce((acc, p) => acc + p[k], 0);
    const gaps = (xs: string[]): Cell => (xs.length ? text(xs.join(', ')) : blank());
    tables.push({
      id: 'fin-fc',
      title: '12-month forecast',
      headers: [
        { label: 'Month' }, { label: 'Contracted revenue', numeric: true }, { label: 'Pipeline (not contracted)', numeric: true },
        { label: 'Costs', numeric: true }, { label: 'Contribution', numeric: true }, { label: 'Margin', numeric: true }, { label: 'Buildings left out (missing data)' },
      ],
      rows: F.proj.map((p) => ({
        cells: [
          text(`${MONTHS[Number(p.date.slice(5, 7)) - 1]} ${p.date.slice(0, 4)}`), money(p.rev), money(p.pipe), money(p.cost), money(p.contrib),
          pct(p.revC ? p.contrib / p.revC : null), gaps(p.costGaps),
        ],
      })),
      foot: [text('12-month total'), money(sum('rev')), money(sum('pipe')), money(sum('cost')), money(sum('contrib')), pct(sum('revC') ? sum('contrib') / sum('revC') : null), blank()],
    });
  }

  return {
    stats,
    tables,
    data: F,
    mix: [
      { label: 'Seats', value: F.seat },
      { label: 'Parking', value: F.park },
      { label: 'Other charges', value: F.charges },
    ],
    costBreakdown: Object.entries(F.costCats).map(([label, value]) => ({ label, value })),
    forecast: F.proj,
  };
}

import { attribution } from '../domain/attribution';
import { type BuildingStats, buildingStats, type FloorStats, floorStats } from '../domain/capacity';
import { floorCode } from '../domain/codes';
import { activeOn } from '../domain/dates';
import { type BuildingFinance, buildingFinance, lockinStatusOf, type SeatPrice, seatPrice } from '../domain/finance';
import { count, inr, NOT_AVAILABLE, pct as pctf } from '../domain/format';
import { byId } from '../domain/lookup';
import type { Building, Floor, Snapshot } from '../domain/types';
import type { Filters } from '../filters';
import { routes } from '../routes';
import { blank, date, money, num, pct, stageCode, type Stat, stat, type Table, text } from './table';

/** One building: key figures, floor stack, profile and its five tabs. Demo: `P.building`. */

export type BuildingTab = 'floors' | 'lease' | 'costs' | 'clients' | 'docs';
export const BUILDING_TABS: readonly BuildingTab[] = ['floors', 'lease', 'costs', 'clients', 'docs'];

export type BuildingView = {
  building: Building;
  stats: Stat[];
  tables: Table[];
  buildingStats: BuildingStats;
  fin: BuildingFinance;
  price: SeatPrice;
  lockin: string | null;
  /** Top floor first, like a section through the building. */
  floorStack: { floor: Floor; code: string; stats: FloorStats }[];
  counts: { floors: number; leases: number; costs: number };
};

export function buildingView(s: Snapshot, f: Filters, buildingId: string, tab: BuildingTab): BuildingView | null {
  const b = byId(s.buildings, buildingId);
  if (!b) return null;
  const dt = f.asOf;
  const st = buildingStats(s, b, dt);
  const att = attribution(s, dt);
  const fin = buildingFinance(s, b, dt, att);
  const fs = s.floors.filter((x) => x.buildingId === b.id).sort((p, q) => (q.level ?? 0) - (p.level ?? 0));
  const leases = s.leases.filter((l) => l.buildingId === b.id);
  const costs = s.costs.filter((o) => o.buildingId === b.id);

  const stats = [
    stat('Billable seats', 'num', st.rent || null, { sub: `${st.validN} of ${st.leasable} leasable floors have capacity` }),
    stat('Occupied', 'num', st.occValid, { tone: 'occ', sub: st.occPct != null ? pctf(st.occPct) : NOT_AVAILABLE }),
    stat('Available now', 'num', st.available),
    stat('Revenue / month', 'money', fin.rev, {
      sub: `${fin.potential ? `${pctf(fin.rev / fin.potential)} of target` : ''}${fin.revenueComplete ? '' : ' · unpriced agreement'}`,
    }),
    stat('Target revenue / month', 'money', fin.potential, {
      sub: fin.potential != null ? `${count(st.rent)} billable seats × ${inr(b.targetPrice)}` : 'Add floors with billable seats and a target price',
    }),
    stat('Contribution / month', 'money', fin.contrib, { sub: fin.contrib == null ? fin.contribWhy : fin.margin != null ? `${pctf(fin.margin)} margin` : 'no revenue yet, so no margin' }),
  ];

  const tables: Table[] = [];
  if (tab === 'floors') {
    tables.push({
      id: `floors-${b.id}`,
      title: `Floors ${b.code}`,
      headers: [
        { label: 'Code' }, { label: 'Floor' }, { label: 'Total seats (capacity)', numeric: true }, { label: 'Billable seats', numeric: true },
        { label: 'Target seats (budget)', numeric: true }, { label: 'Chargeable (sq ft)', numeric: true }, { label: 'Carpet (sq ft)', numeric: true },
        { label: 'Occupied', numeric: true }, { label: 'Committed', numeric: true }, { label: 'Pipeline', numeric: true },
        { label: 'Available', numeric: true }, { label: 'Occupancy', numeric: true }, { label: 'Revenue / month', numeric: true },
      ],
      rows: fs.slice().sort((p, q) => (p.level ?? 0) - (q.level ?? 0)).map((fl) => {
        const fst = floorStats(s, fl, dt);
        return {
          id: fl.id,
          cells: [
            text(floorCode(b, fl)), text(fl.label), num(fl.totalSeats), num(fl.rentableSeats), num(fl.targetSeats),
            num(fl.chargeableArea), num(fl.carpetArea), num(fst.occ), num(fst.com), num(fst.pipe), num(fst.available),
            pct(fst.occPct), money(att.floorRev[fl.id] || 0),
          ],
        };
      }),
      foot: null,
    });
  } else if (tab === 'lease') {
    tables.push({
      id: `lease-${b.id}`,
      title: `Landlord leases ${b.code}`,
      headers: [
        { label: 'Landlord' }, { label: 'Start' }, { label: 'End' }, { label: 'Lock-in (months)', numeric: true },
        { label: 'Notice (months)', numeric: true }, { label: 'Rent / month', numeric: true }, { label: 'CAM / month', numeric: true },
        { label: 'Escalation (%)', numeric: true }, { label: 'In force' },
      ],
      rows: leases.map((l) => ({
        id: l.id,
        cells: [
          text(l.landlord), date(l.startDate), date(l.endDate), num(l.lockinMonths), num(l.noticeMonths),
          money(l.rent), money(l.cam), num(l.escalationPct), text(activeOn(l, dt) ? 'Yes' : 'No'),
        ],
      })),
      foot: null,
    });
  } else if (tab === 'costs') {
    tables.push({
      id: `costs-${b.id}`,
      title: `Operating costs ${b.code}`,
      headers: [{ label: 'Category' }, { label: 'Description' }, { label: 'Start' }, { label: 'End' }, { label: 'Amount / month', numeric: true }],
      rows: costs.map((o) => ({
        id: o.id,
        cells: [text(o.category), text(o.description), date(o.startDate), o.endDate ? date(o.endDate) : text('Ongoing'), money(o.amount)],
      })),
      foot: [text('Total in force'), blank(), blank(), blank(), money(costs.filter((o) => activeOn(o, dt)).reduce((sum, o) => sum + (o.amount || 0), 0))],
    });
  } else if (tab === 'clients') {
    const fids = new Set(s.floors.filter((x) => x.buildingId === b.id).map((x) => x.id));
    tables.push({
      id: `bclients-${b.id}`,
      title: 'Clients in building',
      headers: [{ label: 'Client' }, { label: 'Code' }, { label: 'Floor' }, { label: 'Stage' }, { label: 'Seats', numeric: true }, { label: 'From' }, { label: 'To' }],
      rows: s.allocations.filter((x) => fids.has(x.floorId)).map((x) => {
        const a = byId(s.agreements, x.agreementId)!;
        const cl = byId(s.clients, a.clientId)!;
        const fl = byId(s.floors, x.floorId)!;
        return {
          href: routes.client(cl.id),
          cells: [text(cl.name), text(cl.alias), text(floorCode(b, fl)), stageCode(a.stage), num(x.workstations), date(x.startDate), x.endDate ? date(x.endDate) : text('Open')],
        };
      }),
      foot: null,
    });
  }

  return {
    building: b,
    stats,
    tables,
    buildingStats: st,
    fin,
    price: seatPrice(s, b, dt),
    lockin: lockinStatusOf(s, b, dt),
    floorStack: fs.map((fl) => ({ floor: fl, code: floorCode(b, fl), stats: floorStats(s, fl, dt) })),
    counts: { floors: fs.length, leases: leases.length, costs: costs.length },
  };
}

import { attribution, monthlyValue } from '../domain/attribution';
import { floorCode } from '../domain/codes';
import { activeOn, addMonths, lockinEndFrom } from '../domain/dates';
import { byId } from '../domain/lookup';
import type { Agreement, Building, Client, Snapshot } from '../domain/types';
import { type Filters, filteredBuildings } from '../filters';
import { routes } from '../routes';
import { blank, date, money, num, pct, stage, type Stat, stat, type Table, text } from './table';

/** Agreements list and one agreement (with its "value counted once" panel). Demo: `P.agreements`, `P.agreement`. */

export type AgreementsView = { stats: Stat[]; tables: Table[] };

const statusOf = (a: Agreement, dt: string) => (a.stage === 'agreement_signed' && activeOn(a, dt) ? 'In force' : 'Upcoming');

export function agreementsView(s: Snapshot, f: Filters): AgreementsView {
  const dt = f.asOf;
  const q = f.q.toLowerCase();
  const cids = new Set(filteredBuildings(s, f).map((b) => b.id));
  const rows: Table['rows'] = [];
  for (const a of s.agreements) {
    if (!f.stages.includes(a.stage)) continue;
    const cl = byId(s.clients, a.clientId)!;
    const als = s.allocations.filter((x) => x.agreementId === a.id);
    const bl = [...new Set(als.map((x) => byId(s.buildings, byId(s.floors, x.floorId)!.buildingId)!))];
    if ((f.city || f.buildingId) && !bl.some((b) => cids.has(b.id))) continue;
    if (q && !`${cl.name} ${cl.alias} ${a.manager || ''}`.toLowerCase().includes(q)) continue;
    if (a.stage === 'agreement_signed' && a.endDate && a.endDate < dt) continue;
    rows.push({
      href: routes.agreement(a.id),
      cells: [
        text(cl.name), stage(a.stage), text(statusOf(a, dt)), text(a.manager), date(a.signedDate), date(a.startDate),
        a.endDate ? date(a.endDate) : text('Open'), num(a.workstations), money(a.pricePerWs), text(a.billing),
        money(monthlyValue(a)), num(a.lockinMonths), num(a.noticeMonths), money(a.deposit), text(bl.map((b) => b.code).join(' + ')),
      ],
    });
  }
  const att = attribution(s, dt);
  return {
    stats: [
      stat('Contracted revenue in force', 'money', att.current, { sub: `${att.inForce} signed agreements, each counted once` }),
      stat('Attributed to floors', 'money', att.attributed),
      stat('Not attributed to a floor', 'money', att.notAttributed, { sub: 'seats not yet allocated' }),
      stat('Unpriced in force', 'num', att.unpriced, { sub: 'revenue not available' }),
    ],
    tables: [{
      id: 'agreements',
      title: 'Agreements',
      headers: [
        { label: 'Client' }, { label: 'Stage' }, { label: 'Status' }, { label: 'Account manager' }, { label: 'Signed' },
        { label: 'Start' }, { label: 'End' }, { label: 'Seats', numeric: true }, { label: 'Price / seat', numeric: true },
        { label: 'Billing' }, { label: 'Monthly value', numeric: true }, { label: 'Lock-in (months)', numeric: true },
        { label: 'Notice (months)', numeric: true }, { label: 'Security deposit', numeric: true }, { label: 'Buildings' },
      ],
      rows,
      foot: null,
    }],
  };
}

export type AgreementView = {
  agreement: Agreement;
  client: Client;
  status: 'In force' | 'Upcoming';
  stats: Stat[];
  tables: Table[];
  /** "Value counted once": the agreement's value, and how much of it reaches floors. */
  countedOnce: { value: number | null; seatsNow: number; attributed: number | null; notAttributed: number | null; overAllocated: boolean };
  lockinEnds: string | null;
  noticeBy: string | null;
  buildings: Building[];
};

export function agreementView(s: Snapshot, f: Filters, agreementId: string): AgreementView | null {
  const a = byId(s.agreements, agreementId);
  if (!a) return null;
  const cl = byId(s.clients, a.clientId)!;
  const dt = f.asOf;
  const als = s.allocations.filter((x) => x.agreementId === a.id);
  const v = monthlyValue(a);
  const seats = als.filter((x) => activeOn(x, dt)).reduce((sum, x) => sum + x.workstations, 0);
  const scale = seats > a.workstations ? a.workstations / seats : 1;
  const inForce = a.stage === 'agreement_signed' && activeOn(a, dt);
  // Unknown value (no price or billing cycle) is unknown, never ₹0 — same rule as the rows.
  const attSum = !inForce ? 0 : v != null ? (v * Math.min(seats, a.workstations)) / a.workstations : null;
  const rows: Table['rows'] = als.map((x) => {
    const fl = byId(s.floors, x.floorId)!;
    const b = byId(s.buildings, fl.buildingId)!;
    const on = a.stage === 'agreement_signed' && activeOn(x, dt) && activeOn(a, dt);
    return {
      href: routes.building(b.id),
      cells: [
        text(b.name), text(floorCode(b, fl)), num(x.workstations), date(x.startDate), x.endDate ? date(x.endDate) : text('Open'),
        pct((x.workstations / a.workstations) * scale), money(on && v != null ? (v * x.workstations / a.workstations) * scale : on ? null : 0),
      ],
    };
  });
  return {
    agreement: a,
    client: cl,
    status: statusOf(a, dt),
    stats: [],
    tables: [{
      id: `alloc-${a.id}`,
      title: `${cl.alias} allocations`,
      headers: [
        { label: 'Building' }, { label: 'Floor' }, { label: 'Seats', numeric: true }, { label: 'From' }, { label: 'To' },
        { label: 'Share of value', numeric: true }, { label: 'Revenue / month', numeric: true },
      ],
      rows,
      foot: [text('Total'), blank(), num(als.reduce((sum, x) => sum + x.workstations, 0)), blank(), blank(), blank(), money(attSum)],
    }],
    countedOnce: {
      value: v,
      seatsNow: seats,
      attributed: attSum,
      notAttributed: v != null && inForce && attSum != null ? v - attSum : null,
      overAllocated: seats > a.workstations,
    },
    lockinEnds: a.lockinMonths ? lockinEndFrom(a.startDate, a.lockinMonths) : null,
    noticeBy: a.endDate && a.noticeMonths ? addMonths(a.endDate, -a.noticeMonths) : null,
    buildings: [...new Set(als.map((x) => byId(s.buildings, byId(s.floors, x.floorId)!.buildingId)!))],
  };
}

import { attribution, monthlyValue } from '../domain/attribution';
import { type ClientFin, clientFin } from '../domain/clients';
import { floorCode } from '../domain/codes';
import { activeOn } from '../domain/dates';
import { count, lakh } from '../domain/format';
import { byId, stageOf } from '../domain/lookup';
import type { Agreement, Client, Floor, Snapshot } from '../domain/types';
import { type Filters, filteredBuildings } from '../filters';
import { routes } from '../routes';
import { blank, date, money, num, pct, stage, type Stat, stat, type Table, text } from './table';

/**
 * Clients (the demo's "clients"): current revenue against target, by client and by
 * account manager, and one client's detail. Demo: `P.clients`, `P.client`.
 */

type Listed = { client: Client; agreements: Agreement[]; buildings: string[]; floors: Floor[]; occupied: number; fin: ClientFin };

export type ManagerTotal = { manager: string; rev: number; target: number; clients: number; incomplete: boolean };

export type ClientsView = {
  stats: Stat[];
  tables: Table[];
  /** Clients with an agreement in force, highest current revenue first. */
  byClient: { client: Client; rev: number | null; target: number | null; managers: string[] }[];
  byManager: ManagerTotal[];
  unpriced: string[];
};

export function clientsView(s: Snapshot, f: Filters): ClientsView {
  const dt = f.asOf;
  const q = f.q.toLowerCase();
  const cids = new Set(filteredBuildings(s, f).map((b) => b.id));
  const filtered = Boolean(f.city || f.buildingId);

  const list: Listed[] = [];
  for (const cl of s.clients) {
    const ags = s.agreements.filter((a) => a.clientId === cl.id && f.stages.includes(a.stage));
    const als = s.allocations.filter((x) => ags.some((a) => a.id === x.agreementId));
    const fl = als.map((x) => byId(s.floors, x.floorId)).filter((x): x is Floor => Boolean(x) && cids.has(x!.buildingId));
    if (!fl.length && filtered) continue;
    const fin = clientFin(s, cl, dt, filtered ? cids : null, filtered, f.stages);
    if (q && !`${cl.name} ${cl.alias} ${cl.industry || ''} ${fin.managers.join(' ')}`.toLowerCase().includes(q)) continue;
    const buildings = [...new Set(fl.map((x) => byId(s.buildings, x.buildingId)!.code))];
    // Occupied seats are revenue seats: signed agreements in force, whatever stages the filter
    // shows — the same rule as current revenue (clientFin), so revenue per seat never divides
    // revenue by a stage-filtered seat count (pipeline-only used to show revenue with 0 seats).
    const occupied = s.allocations
      .filter((x) => stageOf(s, x) === 'agreement_signed' && activeOn(x, dt) && s.agreements.some((a) => a.id === x.agreementId && a.clientId === cl.id))
      .filter((x) => { const fx = byId(s.floors, x.floorId); return Boolean(fx) && cids.has(fx!.buildingId); })
      .reduce((sum, x) => sum + x.workstations, 0);
    list.push({ client: cl, agreements: ags, buildings, floors: fl, occupied, fin });
  }
  // The snapshot keeps whatever order Postgres returned (no ORDER BY), so sort here:
  // by name, case- and accent-insensitive, so the table reads like a directory.
  list.sort((p, r) => p.client.name.localeCompare(r.client.name, 'en', { sensitivity: 'base' }));

  const active = list.filter((x) => x.fin.parts.length);
  const tRev = active.reduce((sum, x) => sum + (x.fin.rev || 0), 0);
  const tTar = active.reduce((sum, x) => sum + (x.fin.target || 0), 0);
  const priced = active.filter((x) => x.fin.rev != null);
  const tTarP = priced.reduce((sum, x) => sum + (x.fin.target || 0), 0);
  const ach = tTarP ? tRev / tTarP : null;
  const occP = priced.reduce((sum, x) => sum + x.occupied, 0);
  const top = active.slice().sort((p, r) => (r.fin.rev || 0) - (p.fin.rev || 0));
  const top3 = top.slice(0, 3).reduce((sum, x) => sum + (x.fin.rev || 0), 0);

  const byMgr = new Map<string, ManagerTotal>();
  for (const x of active) {
    // Revenue is split over the managers of the agreements that EARN it (signed, in force),
    // not the stage-filtered list — otherwise pipeline-only showed revenue but no managers.
    const ms = new Set(s.agreements.filter((a) => a.clientId === x.client.id && a.stage === 'agreement_signed' && activeOn(a, dt)).map((a) => a.manager || 'Unassigned'));
    const share = 1 / Math.max(1, ms.size);
    for (const m of ms) {
      const t = byMgr.get(m) ?? { manager: m, rev: 0, target: 0, clients: 0, incomplete: false };
      if (x.fin.revNA) t.incomplete = true;
      t.rev += (x.fin.rev || 0) * share;
      t.target += (x.fin.target || 0) * share;
      t.clients++;
      byMgr.set(m, t);
    }
  }

  const table: Table = {
    id: 'clients',
    title: 'Clients',
    headers: [
      { label: 'Client' }, { label: 'Code' }, { label: 'Account manager' }, { label: 'Industry' },
      { label: 'Agreements', numeric: true }, { label: 'Buildings' }, { label: 'Floors', numeric: true },
      { label: 'Occupied seats', numeric: true }, { label: 'Current revenue / month', numeric: true },
      { label: 'Target revenue / month', numeric: true }, { label: '% of target', numeric: true },
    ],
    rows: list.map((x) => ({
      href: routes.client(x.client.id),
      cells: [
        // The manager lives on each agreement, so a client with none has no manager to show —
        // say that, rather than "Not available" (which reads like missing data).
        text(x.client.name), text(x.client.alias),
        // Checked against ALL agreements, not the stage-filtered ones: a pipeline-only client
        // viewed under "Agreement signed only" has agreements, just none in view.
        text(s.agreements.some((a) => a.clientId === x.client.id) ? x.fin.managers.join(', ') : 'No agreement yet'),
        text(x.client.industry),
        num(x.agreements.length), text(x.buildings.join(', ')), num(new Set(x.floors.map((fx) => fx.id)).size),
        num(x.occupied), money(x.fin.rev), money(x.fin.target), pct(x.fin.pct),
      ],
    })),
    foot: [
      text('Total'), blank(), blank(), blank(), num(list.reduce((sum, x) => sum + x.agreements.length, 0)), blank(), blank(),
      num(list.reduce((sum, x) => sum + x.occupied, 0)), money(tRev), money(tTar), pct(ach),
    ],
  };

  return {
    stats: [
      stat('Active clients', 'num', active.length, { sub: `of ${list.length} clients have an agreement in force` }),
      stat('Current revenue', 'money', tRev, { sub: 'per month, agreements in force' }),
      stat('Target revenue', 'money', tTar, { sub: 'same seats at target price' }),
      stat('Achieved', 'pct', ach, {
        tone: ach != null && ach < 0.9 ? 'pipe' : 'occ',
        sub: `${active.some((x) => x.fin.revNA) ? 'priced clients only · ' : ''}gap ${lakh(Math.max(tTarP - tRev, 0))}`,
      }),
      stat('Revenue per occupied seat', 'money', occP ? tRev / occP : null, { exact: true, sub: `${count(occP)} priced seats` }),
      stat('Top 3 clients', 'pct', tRev ? top3 / tRev : null, { sub: 'of current revenue' }),
    ],
    tables: [table],
    byClient: top.map((x) => ({ client: x.client, rev: x.fin.rev, target: x.fin.target, managers: x.fin.managers })),
    byManager: [...byMgr.values()].sort((p, r) => r.rev - p.rev),
    unpriced: active.filter((x) => x.fin.revNA).map((x) => x.client.name),
  };
}

export type ClientView = {
  client: Client;
  managers: string[];
  stats: Stat[];
  tables: Table[];
  fin: ClientFin;
  /** Current revenue against target per building floor. */
  byLocation: { label: string; buildingId: string; rev: number | null; target: number }[];
};

const statusOf = (a: Agreement, dt: string) => (a.stage === 'agreement_signed' && activeOn(a, dt) ? 'In force' : 'Upcoming');

export function clientView(s: Snapshot, f: Filters, clientId: string): ClientView | null {
  const cl = byId(s.clients, clientId);
  if (!cl) return null;
  const dt = f.asOf;
  const ags = s.agreements.filter((a) => a.clientId === cl.id);
  const fin = clientFin(s, cl, dt, null, false, f.stages);
  const att = attribution(s, dt);

  const rel: Table = {
    id: `rel-${cl.id}`,
    title: `${cl.alias} buildings and floors`,
    headers: [
      { label: 'Building' }, { label: 'Floor' }, { label: 'Stage' }, { label: 'Seats', numeric: true }, { label: 'From' }, { label: 'To' },
      { label: 'Current revenue / month', numeric: true }, { label: 'Target revenue / month', numeric: true }, { label: '% of target', numeric: true },
    ],
    rows: s.allocations.filter((x) => ags.some((a) => a.id === x.agreementId)).map((x) => {
      const a = byId(s.agreements, x.agreementId)!;
      const fl = byId(s.floors, x.floorId)!;
      const b = byId(s.buildings, fl.buildingId)!;
      const on = a.stage === 'agreement_signed' && activeOn(x, dt) && activeOn(a, dt);
      const r = att.rows.find((row) => row.agreement.id === a.id);
      const share = on && r && r.value != null ? (r.value * x.workstations / a.workstations) * (r.seats > a.workstations ? a.workstations / r.seats : 1) : null;
      const tgt = on && b.targetPrice != null ? x.workstations * b.targetPrice : null;
      return {
        href: routes.building(b.id),
        cells: [
          text(b.name), text(floorCode(b, fl)), stage(a.stage), num(x.workstations), date(x.startDate),
          x.endDate ? date(x.endDate) : text('Open'), money(share), money(tgt), pct(share != null && tgt ? share / tgt : null),
        ],
      };
    }),
    foot: null,
  };

  const cag: Table = {
    id: `cag-${cl.id}`,
    title: `${cl.alias} agreements`,
    headers: [
      { label: 'Stage' }, { label: 'Status' }, { label: 'Account manager' }, { label: 'Start' }, { label: 'End' },
      { label: 'Seats', numeric: true }, { label: 'Price / seat', numeric: true }, { label: 'Billing' }, { label: 'Monthly value', numeric: true },
    ],
    rows: ags.map((a) => ({
      href: routes.agreement(a.id),
      cells: [
        stage(a.stage), text(statusOf(a, dt)), text(a.manager), date(a.startDate), a.endDate ? date(a.endDate) : text('Open'),
        num(a.workstations), money(a.pricePerWs), text(a.billing), money(monthlyValue(a)),
      ],
    })),
    foot: null,
  };

  const loc = new Map<string, { label: string; buildingId: string; rev: number; target: number; na: boolean }>();
  for (const p of fin.parts) {
    const k = `${p.building.id}|${p.floor.id}`;
    const e = loc.get(k) ?? { label: `${p.building.name} ${floorCode(p.building, p.floor)}`, buildingId: p.building.id, rev: 0, target: 0, na: false };
    if (p.rev == null) e.na = true;
    else e.rev += p.rev;
    e.target += p.target || 0;
    loc.set(k, e);
  }

  return {
    client: cl,
    managers: [...new Set(ags.map((a) => a.manager).filter((m): m is string => Boolean(m)))],
    stats: [
      stat('Occupied now', 'num', fin.seats, { sub: 'workstations' }),
      stat('Current revenue', 'money', fin.rev, { sub: fin.revNA ? 'incomplete: an agreement has no price or billing cycle' : 'per month, in force' }),
      stat('Target revenue', 'money', fin.target, { sub: 'seats × building target price' }),
      stat('Achieved', 'pct', fin.pct, {
        tone: fin.pct != null && fin.pct < 0.9 ? 'pipe' : 'occ',
        sub: fin.pct != null && fin.rev != null && fin.target != null
          ? `${fin.rev >= fin.target ? 'above target by ' : 'gap '}${lakh(Math.abs(fin.target - fin.rev))}` : null,
      }),
      stat('Agreements', 'num', ags.length, { sub: `${ags.filter((a) => a.stage === 'agreement_signed' && activeOn(a, dt)).length} in force` }),
    ],
    tables: [rel, cag],
    fin,
    byLocation: [...loc.values()].map(({ na, ...e }) => ({ ...e, rev: na ? null : e.rev })),
  };
}

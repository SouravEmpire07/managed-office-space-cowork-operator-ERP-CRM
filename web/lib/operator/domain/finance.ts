import { type Attribution, attribution, monthlyValue } from './attribution';
import { type BuildingStats, buildingStats } from './capacity';
import { activeOn, addMonths, lockinEndFrom } from './dates';
import { byId, floorIdsOf, stageOf } from './lookup';
import type { Agreement, Building, ClientCharge, Lease, Snapshot, Stage } from './types';

/**
 * Building finance, unit economics, deposits and the 12-month forecast.
 * Ported verbatim from the demo (`lockinStatusOf`, `seatPrice`, `chargesFor`, `centreFin`,
 * `costParts`, `anniversariesBetween`, `projectMonth`, `financeData`). The demo's global
 * filters become explicit parameters: `buildings` replaces `fCentres(d)`, `stages`
 * replaces `stageOn`.
 */

/**
 * The building's head lease: the one in force on `asOf`; otherwise the most recent one that has
 * started, otherwise the next one to start. Rent and lock-in live ONLY on the landlord lease —
 * the building record no longer carries its own copy (they used to disagree).
 */
export function headLease(s: Snapshot, b: Building, asOf: string): Lease | null {
  const ls = s.leases.filter((l) => l.buildingId === b.id).sort((x, y) => x.startDate.localeCompare(y.startDate));
  return ls.find((l) => activeOn(l, asOf))
    ?? [...ls].reverse().find((l) => l.startDate <= asOf)
    ?? ls.find((l) => l.startDate > asOf)
    ?? null;
}

export type BuildingLockin = { lease: Lease | null; end: string | null; status: string | null };

/**
 * Lock-in end = head-lease start + lock-in months (calendar months, month-end clamped).
 * The head lease can be a FUTURE lease or one that has already ENDED (when none is in force);
 * neither puts the building "In lock-in", so those read "Lease not started" / "Lease ended".
 */
export function buildingLockin(s: Snapshot, b: Building, asOf: string): BuildingLockin {
  const lease = headLease(s, b, asOf);
  const end = lease ? lockinEndFrom(lease.startDate, lease.lockinMonths) : null;
  let status: string | null = null;
  if (lease && end) {
    if (lease.startDate > asOf) status = 'Lease not started';
    else if (!activeOn(lease, asOf)) status = 'Lease ended';
    else status = asOf < end ? 'In lock-in' : 'Out of lock-in';
  }
  return { lease, end, status };
}

/**
 * Landlord rent in force on `asOf`: the SUM over every lease in force (the same leases the P&L
 * adds up), so the building page and form never show one landlord's rent while the P&L uses two.
 * `rent` is null when no lease is in force or one of them has no rent recorded.
 */
export function rentInForce(s: Snapshot, b: Building, asOf: string): { leases: Lease[]; rent: number | null } {
  const leases = s.leases.filter((l) => l.buildingId === b.id && activeOn(l, asOf));
  const rent = leases.length && leases.every((l) => l.rent != null) ? leases.reduce((sum, l) => sum + (l.rent as number), 0) : null;
  return { leases, rent };
}

export function lockinStatusOf(s: Snapshot, b: Building, asOf: string): string | null {
  return buildingLockin(s, b, asOf).status;
}

export type SeatPrice = { value: number | null; source: 'calculated' | null; seats?: number };

/**
 * Average monthly price per seat, weighted by signed seats in force. Calculated only — the
 * hand-entered avg_price was removed from the form, so a stale stored value must not leak in.
 */
export function seatPrice(s: Snapshot, b: Building, asOf: string): SeatPrice {
  const fids = floorIdsOf(s, b);
  let v = 0;
  let n = 0;
  for (const x of s.allocations) {
    if (!fids.includes(x.floorId) || !activeOn(x, asOf)) continue;
    const a = byId(s.agreements, x.agreementId);
    if (!a || a.stage !== 'agreement_signed' || !activeOn(a, asOf)) continue;
    const mv = monthlyValue(a);
    if (mv == null) continue;
    v += (mv / a.workstations) * x.workstations;
    n += x.workstations;
  }
  if (n) return { value: v / n, source: 'calculated', seats: n };
  return { value: null, source: null };
}

/** Client charges in force on the given floors. */
export function chargesFor(s: Snapshot, floorIds: string[], asOf: string): ClientCharge[] {
  return s.charges.filter((h) => activeOn(h, asOf) && (h.floorId ? floorIds.includes(h.floorId) : false));
}

export type BuildingFinance = {
  rev: number;
  seatRev: number;
  revSource: 'calculated' | 'none';
  chargeRev: number;
  parkRev: number;
  otherRev: number;
  unpriced: number;
  revenueComplete: boolean;
  land: number | null;
  rentCam: number | null;
  landSource: string | null;
  landWhy: string | null;
  op: number | null;
  opWhy: string | null;
  contrib: number | null;
  contribWhy: string | null;
  margin: number | null;
  potential: number | null;
};

export function buildingFinance(s: Snapshot, b: Building, asOf: string, att: Attribution): BuildingFinance {
  const fids = floorIdsOf(s, b);
  let seatRev = 0;
  for (const id of fids) seatRev += att.floorRev[id] || 0;
  const hasSigned = s.allocations.some(
    (x) => fids.includes(x.floorId) && activeOn(x, asOf) && stageOf(s, x) === 'agreement_signed',
  );
  // Seat revenue comes only from signed agreements. (The hand-entered current_revenue fallback
  // was removed with the field — the form now shows the calculated TARGET revenue instead.)
  const revSource: BuildingFinance['revSource'] = hasSigned ? 'calculated' : 'none';
  const chargeRev = chargesFor(s, fids, asOf).reduce((sum, h) => sum + (h.amount || 0), 0);
  const parkRev = b.parkingRevenue || 0;
  const rev = seatRev + chargeRev + parkRev;
  const unpriced = s.agreements.filter(
    (a) => a.stage === 'agreement_signed' && activeOn(a, asOf) && monthlyValue(a) == null &&
      s.allocations.some((x) => x.agreementId === a.id && fids.includes(x.floorId) && activeOn(x, asOf)),
  ).length;

  const leases = s.leases.filter((l) => l.buildingId === b.id && activeOn(l, asOf));
  let rentCam: number | null = null;
  let landWhy: string | null = null;
  let landSource: string | null = null;
  if (leases.length) {
    if (leases.some((l) => l.rent == null || l.cam == null)) landWhy = 'Lease rent or CAM not recorded';
    else {
      rentCam = leases.reduce((sum, l) => sum + (l.rent as number) + (l.cam as number), 0);
      landSource = 'landlord lease';
    }
  } else landWhy = 'No landlord lease in force';
  const land = rentCam == null ? null : rentCam + (b.parkingCost || 0);

  const costs = s.costs.filter((o) => o.buildingId === b.id && activeOn(o, asOf));
  let op: number | null = null;
  let opWhy: string | null = null;
  if (!costs.length) opWhy = 'No operating costs recorded';
  else if (costs.some((o) => o.amount == null)) opWhy = 'A cost has no amount';
  else op = costs.reduce((sum, o) => sum + (o.amount as number), 0);

  const revenueComplete = unpriced === 0;
  const contrib = land != null && op != null && revenueComplete ? rev - land - op : null;
  const contribWhy = contrib != null ? null
    : [!revenueComplete ? `${unpriced} agreement(s) without price` : null, landWhy, opWhy].filter(Boolean).join('; ');
  // Target = billable seats on the FLOORS × target price (the building no longer has its own seat count).
  const billable = buildingStats(s, b, asOf).rent;
  const potential = billable && b.targetPrice != null ? billable * b.targetPrice : null;
  return {
    rev, seatRev, revSource, chargeRev, parkRev, otherRev: chargeRev + parkRev, unpriced, revenueComplete,
    land, rentCam, landSource, landWhy, op, opWhy, contrib, contribWhy,
    margin: contrib != null && rev ? contrib / rev : null, potential,
  };
}

export type CostParts = {
  rent: number | null;
  cam: number | null;
  parking: number;
  ops: Record<string, number>;
  opsTotal: number | null;
  src: 'lease' | null;
};

export function costParts(s: Snapshot, b: Building, asOf: string): CostParts {
  const leases = s.leases.filter((l) => l.buildingId === b.id && activeOn(l, asOf));
  let rent: number | null = null;
  let cam: number | null = null;
  let src: CostParts['src'] = null;
  if (leases.length) {
    rent = leases.every((l) => l.rent != null) ? leases.reduce((sum, l) => sum + (l.rent as number), 0) : null;
    cam = leases.every((l) => l.cam != null) ? leases.reduce((sum, l) => sum + (l.cam as number), 0) : null;
    src = 'lease';
  }
  const ops: Record<string, number> = {};
  for (const o of s.costs.filter((c) => c.buildingId === b.id && activeOn(c, asOf))) {
    ops[o.category] = (ops[o.category] || 0) + (o.amount || 0);
  }
  const keys = Object.keys(ops);
  return {
    rent, cam, parking: b.parkingCost || 0, ops,
    opsTotal: keys.length ? keys.reduce((sum, k) => sum + ops[k], 0) : null, src,
  };
}

/** Number of yearly anniversaries of `start` that fall after `from` and on or before `to`. */
export function anniversariesBetween(start: string | null, from: string, to: string): number {
  if (!start) return 0;
  let n = 0;
  let x = addMonths(start, 12);
  while (x <= to) {
    if (x > from) n++;
    x = addMonths(x, 12);
  }
  return n;
}

export type ProjectedMonth = { rev: number; pipe: number; cost: number; revC: number; contrib: number; costGaps: string[] };

/** One forecast month at date `at`, with escalations compounded since `from` (the as-of date). */
export function projectMonth(s: Snapshot, buildings: Building[], from: string, at: string, stages: readonly Stage[]): ProjectedMonth {
  const byB: Record<string, number> = {};
  for (const b of buildings) byB[b.id] = 0;
  let pipe = 0;
  for (const a of s.agreements) {
    const v = monthlyValue(a);
    if (v == null) continue;
    const als = s.allocations.filter((x) => x.agreementId === a.id && activeOn(x, at));
    const seats = als.reduce((sum, x) => sum + x.workstations, 0);
    if (!seats) continue;
    const scale = seats > a.workstations ? a.workstations / seats : 1;
    for (const x of als) {
      const bid = byId(s.floors, x.floorId)?.buildingId;
      if (!bid || !(bid in byB)) continue;
      const part = (v * x.workstations / a.workstations) * scale;
      if (a.stage === 'agreement_signed' && activeOn(a, at)) {
        byB[bid] += part * Math.pow(1 + (a.escalationPct || 0) / 100, anniversariesBetween(a.startDate, from, at));
      } else if (a.stage !== 'agreement_signed' && stages.includes(a.stage)) pipe += part;
    }
  }
  let rev = 0;
  let cost = 0;
  let revC = 0;
  const costGaps: string[] = [];
  for (const b of buildings) {
    const fids = floorIdsOf(s, b);
    const r = byB[b.id] + (b.parkingRevenue || 0) + chargesFor(s, fids, at).reduce((sum, h) => sum + (h.amount || 0), 0);
    rev += r;
    const leases = s.leases.filter((l) => l.buildingId === b.id && activeOn(l, at));
    let land: number | null = null;
    if (leases.length) {
      if (leases.every((l) => l.cam != null)) {
        const rentNow = leases.every((l) => l.rent != null)
          ? leases.reduce((sum, l) => sum + (l.rent as number) * Math.pow(1 + (l.escalationPct || 0) / 100, anniversariesBetween(l.startDate, from, at)), 0)
          : null;
        if (rentNow != null) land = rentNow + leases.reduce((sum, l) => sum + (l.cam as number), 0);
      }
    }
    const costs = s.costs.filter((o) => o.buildingId === b.id && activeOn(o, at));
    if (land == null || !costs.length || costs.some((o) => o.amount == null)) costGaps.push(b.code);
    else {
      cost += land + (b.parkingCost || 0) + costs.reduce((sum, o) => sum + (o.amount as number), 0);
      revC += r;
    }
  }
  return { rev, pipe, cost, revC, contrib: revC - cost, costGaps };
}

export type FinanceRow = {
  building: Building;
  fin: BuildingFinance;
  stats: BuildingStats;
  cost: CostParts;
  price: SeatPrice;
  totalCost: number | null;
  costPerSeat: number | null;
  revPerOcc: number | null;
  breakeven: number | null;
  rentSqft: number | null;
};

export type FinanceData = {
  buildings: Building[];
  rows: FinanceRow[];
  rev: number;
  target: number;
  seat: number;
  park: number;
  charges: number;
  known: FinanceRow[];
  costKnown: number;
  contribKnown: number;
  revKnown: number;
  deposits: number;
  signedNow: Agreement[];
  atRisk: Agreement[];
  riskVal: number;
  proj: (ProjectedMonth & { date: string })[];
  costCats: Record<string, number>;
};

export function financeData(s: Snapshot, buildings: Building[], asOf: string, stages: readonly Stage[]): FinanceData {
  const att = attribution(s, asOf);
  const rows: FinanceRow[] = buildings.map((b) => {
    const fin = buildingFinance(s, b, asOf, att);
    const stats = buildingStats(s, b, asOf);
    const cost = costParts(s, b, asOf);
    const price = seatPrice(s, b, asOf);
    const totalCost = fin.land != null && fin.op != null ? fin.land + fin.op : null;
    return {
      building: b, fin, stats, cost, price, totalCost,
      costPerSeat: totalCost != null && stats.rent ? totalCost / stats.rent : null,
      revPerOcc: stats.occValid && fin.revSource === 'calculated' ? fin.seatRev / stats.occValid : null,
      breakeven: totalCost != null && stats.rent && price.value ? totalCost / (stats.rent * price.value) : null,
      rentSqft: cost.rent != null && b.totalArea ? cost.rent / b.totalArea : null,
    };
  });
  const rev = rows.reduce((sum, r) => sum + (r.fin.rev || 0), 0);
  const target = rows.reduce((sum, r) => sum + (r.fin.potential || 0), 0);
  const seat = rows.reduce((sum, r) => sum + (r.fin.revSource === 'none' ? 0 : r.fin.seatRev), 0);
  const park = rows.reduce((sum, r) => sum + r.fin.parkRev, 0);
  const charges = rows.reduce((sum, r) => sum + r.fin.chargeRev, 0);
  const known = rows.filter((r) => r.totalCost != null && r.fin.contrib != null);
  const costKnown = known.reduce((sum, r) => sum + (r.totalCost as number), 0);
  const contribKnown = known.reduce((sum, r) => sum + (r.fin.contrib as number), 0);
  const revKnown = known.reduce((sum, r) => sum + r.fin.rev, 0);

  const bids = new Set(buildings.map((b) => b.id));
  const inBuildings = (a: Agreement) =>
    s.allocations.some((x) => x.agreementId === a.id && bids.has(byId(s.floors, x.floorId)?.buildingId ?? ''));
  const signedNow = s.agreements.filter((a) => a.stage === 'agreement_signed' && activeOn(a, asOf) && inBuildings(a));
  const deposits = signedNow.filter((a) => a.deposit != null).reduce((sum, a) => sum + (a.deposit as number), 0);
  const h90 = addMonths(asOf, 3);
  const atRisk = signedNow.filter((a) =>
    (a.endDate && a.endDate <= h90) ||
    (a.lockinMonths && (lockinEndFrom(a.startDate, a.lockinMonths) ?? '') > asOf && (lockinEndFrom(a.startDate, a.lockinMonths) ?? '') <= h90));
  const riskVal = atRisk.reduce((sum, a) => sum + (monthlyValue(a) || 0), 0);

  const proj: FinanceData['proj'] = [];
  for (let i = 0; i < 12; i++) {
    const at = i === 0 ? asOf : addMonths(`${asOf.slice(0, 8)}01`, i);
    proj.push({ date: at, ...projectMonth(s, buildings, asOf, at, stages) });
  }

  const costCats: Record<string, number> = {};
  const addCat = (k: string, v: number) => { costCats[k] = (costCats[k] || 0) + v; };
  for (const r of rows) {
    if (r.cost.rent != null) addCat('Landlord rent', r.cost.rent);
    if (r.cost.cam) addCat('CAM', r.cost.cam);
    if (r.cost.parking) addCat('Parking (to landlord)', r.cost.parking);
    for (const [k, v] of Object.entries(r.cost.ops)) addCat(k, v);
  }
  return { buildings, rows, rev, target, seat, park, charges, known, costKnown, contribKnown, revKnown, deposits, signedNow, atRisk, riskVal, proj, costCats };
}

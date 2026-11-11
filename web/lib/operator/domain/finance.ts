import { type Attribution, attribution, monthlyValue } from './attribution';
import { type BuildingStats, buildingStats } from './capacity';
import { activeOn, addMonths } from './dates';
import { byId, floorIdsOf, stageOf } from './lookup';
import type { Agreement, Building, ClientCharge, Snapshot, Stage } from './types';

/**
 * Building finance, unit economics, deposits and the 12-month forecast.
 * Ported verbatim from the demo (`lockinStatusOf`, `seatPrice`, `chargesFor`, `centreFin`,
 * `costParts`, `anniversariesBetween`, `projectMonth`, `financeData`). The demo's global
 * filters become explicit parameters: `buildings` replaces `fCentres(d)`, `stages`
 * replaces `stageOn`.
 */

/** From the lock-in end date when there is one, otherwise the stored status. */
export function lockinStatusOf(b: Building, asOf: string): string | null {
  if (b.lockinEnd) return asOf < b.lockinEnd ? 'In lock-in' : 'Out of lock-in';
  return b.lockinStatus || null;
}

export type SeatPrice = { value: number | null; source: 'calculated' | 'entered' | null; seats?: number };

/** Average monthly price per seat, weighted by signed seats in force; falls back to the entered value. */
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
  return b.avgPrice != null ? { value: b.avgPrice, source: 'entered' } : { value: null, source: null };
}

/** Client charges in force on the given floors. */
export function chargesFor(s: Snapshot, floorIds: string[], asOf: string): ClientCharge[] {
  return s.charges.filter((h) => activeOn(h, asOf) && (h.floorId ? floorIds.includes(h.floorId) : false));
}

export type BuildingFinance = {
  rev: number;
  seatRev: number;
  revSource: 'calculated' | 'entered' | 'none';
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
  let revSource: BuildingFinance['revSource'] = 'calculated';
  if (!hasSigned) {
    if (b.currentRevenue != null) {
      seatRev = b.currentRevenue;
      revSource = 'entered';
    } else revSource = 'none';
  }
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
    if (leases.some((l) => l.rent == null || l.cam == null)) {
      if (b.currentRent != null && leases.every((l) => l.cam != null)) {
        rentCam = b.currentRent + leases.reduce((sum, l) => sum + (l.cam as number), 0);
        landSource = 'building rent + lease CAM';
      } else landWhy = 'Lease rent or CAM not recorded';
    } else {
      rentCam = leases.reduce((sum, l) => sum + (l.rent as number) + (l.cam as number), 0);
      landSource = 'landlord lease';
    }
  } else if (b.currentRent != null) {
    rentCam = b.currentRent;
    landSource = 'building record (rent only)';
  } else landWhy = 'No landlord lease or current rent recorded';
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
  const potential = b.totalSeats != null && b.targetPrice != null ? b.totalSeats * b.targetPrice : null;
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
  src: 'lease' | 'building' | null;
};

export function costParts(s: Snapshot, b: Building, asOf: string): CostParts {
  const leases = s.leases.filter((l) => l.buildingId === b.id && activeOn(l, asOf));
  let rent: number | null = null;
  let cam: number | null = null;
  let src: CostParts['src'] = null;
  if (leases.length) {
    const r = leases.every((l) => l.rent != null) ? leases.reduce((sum, l) => sum + (l.rent as number), 0) : b.currentRent;
    rent = r == null ? null : r;
    cam = leases.every((l) => l.cam != null) ? leases.reduce((sum, l) => sum + (l.cam as number), 0) : null;
    src = 'lease';
  } else if (b.currentRent != null) {
    rent = b.currentRent;
    cam = 0;
    src = 'building';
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
    let r = byB[b.id] + (b.parkingRevenue || 0) + chargesFor(s, fids, at).reduce((sum, h) => sum + (h.amount || 0), 0);
    const hasSigned = s.allocations.some(
      (x) => fids.includes(x.floorId) && activeOn(x, at) && stageOf(s, x) === 'agreement_signed',
    );
    if (!hasSigned && b.currentRevenue != null) r += b.currentRevenue;
    rev += r;
    const leases = s.leases.filter((l) => l.buildingId === b.id && activeOn(l, at));
    let land: number | null = null;
    if (leases.length) {
      if (leases.every((l) => l.cam != null)) {
        const rentNow = leases.every((l) => l.rent != null)
          ? leases.reduce((sum, l) => sum + (l.rent as number) * Math.pow(1 + (l.escalationPct || 0) / 100, anniversariesBetween(l.startDate, from, at)), 0)
          : b.currentRent;
        if (rentNow != null) land = rentNow + leases.reduce((sum, l) => sum + (l.cam as number), 0);
      }
    } else if (b.currentRent != null) land = b.currentRent;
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
      rentSqft: b.currentRent != null && b.totalArea ? b.currentRent / b.totalArea : null,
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
    (a.lockinMonths && addMonths(a.startDate, a.lockinMonths) > asOf && addMonths(a.startDate, a.lockinMonths) <= h90));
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

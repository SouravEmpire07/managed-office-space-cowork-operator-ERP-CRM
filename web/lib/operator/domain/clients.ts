import { monthlyValue } from './attribution';
import { activeOn } from './dates';
import { byId } from './lookup';
import type { Agreement, Building, Client, Floor, Snapshot, Stage } from './types';

/**
 * A client's current revenue (signed agreements in force, counted once) against its
 * target revenue (seats × the building's target price). Ported verbatim from the demo
 * (`clientFin`). `buildingIds` limits the parts to filtered buildings; `filtered` says a
 * city/building filter is on (then seats not yet on a floor are left out).
 */

export type ClientFinPart = {
  building: Building;
  floor: Floor;
  seats: number;
  rev: number | null;
  target: number | null;
  agreement: Agreement;
};

export type ClientFin = {
  rev: number | null;
  revNA: boolean;
  target: number | null;
  targetGap: number;
  seats: number;
  unalloc: number;
  unallocTarget: number;
  parts: ClientFinPart[];
  managers: string[];
  pct: number | null;
};

export function clientFin(
  s: Snapshot, c: Client, asOf: string, buildingIds: Set<string> | null, filtered: boolean, stages: readonly Stage[],
): ClientFin {
  const parts: ClientFinPart[] = [];
  let rev = 0;
  let revNA = false;
  let target = 0;
  let targetGap = 0;
  let seats = 0;
  let unalloc = 0;
  for (const a of s.agreements.filter((x) => x.clientId === c.id && x.stage === 'agreement_signed' && activeOn(x, asOf))) {
    const v = monthlyValue(a);
    const als = s.allocations.filter((x) => x.agreementId === a.id && activeOn(x, asOf));
    const tot = als.reduce((sum, x) => sum + x.workstations, 0);
    const scale = tot > a.workstations ? a.workstations / tot : 1;
    for (const x of als) {
      const floor = byId(s.floors, x.floorId);
      const building = floor && byId(s.buildings, floor.buildingId);
      if (!floor || !building) continue;
      if (buildingIds && !buildingIds.has(building.id)) continue;
      const r = v == null ? null : (v * x.workstations / a.workstations) * scale;
      const t = building.targetPrice != null ? x.workstations * scale * building.targetPrice : null;
      parts.push({ building, floor, seats: x.workstations, rev: r, target: t, agreement: a });
      seats += x.workstations;
      if (r == null) revNA = true;
      else rev += r;
      if (t == null) targetGap++;
      else target += t;
    }
    if (!filtered && v != null && tot < a.workstations) {
      rev += (v * (a.workstations - tot)) / a.workstations;
      unalloc += a.workstations - tot;
    }
  }
  const priced = parts.filter((p) => p.target != null).reduce((sum, p) => sum + p.seats, 0);
  let unallocTarget = 0;
  if (unalloc && priced) {
    unallocTarget = (unalloc * target) / priced;
    target += unallocTarget;
  }
  const managers = [...new Set(
    s.agreements.filter((a) => a.clientId === c.id && stages.includes(a.stage)).map((a) => a.manager).filter((m): m is string => Boolean(m)),
  )];
  const hasRev = parts.length > 0 || unalloc > 0;
  return {
    rev: revNA ? null : rev,
    revNA,
    target: hasRev ? (priced || !parts.length ? target : null) : 0,
    targetGap,
    seats,
    unalloc,
    unallocTarget,
    parts,
    managers,
    pct: !revNA && hasRev && target ? rev / target : null,
  };
}

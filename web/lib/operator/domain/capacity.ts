import { activeOn } from './dates';
import { floorsOf, stageOf } from './lookup';
import type { Building, Floor, Snapshot } from './types';

/**
 * Seat capacity per floor and per building. Ported verbatim from the demo
 * (`capValid`, `floorStats`, `centreStats`).
 *
 * occupied  = Agreement-signed allocations in force on the date
 * committed = Agreement-signed allocations that start later
 * pipeline  = allocations of earlier stages that haven't ended (never revenue or occupancy)
 */

export type FloorStats = {
  valid: boolean;
  occ: number;
  com: number;
  pipe: number;
  rentable: number | null;
  available: number | null;
  free: number | null;
  occPct: number | null;
  over: number;
  reason: string | null;
};

export type BuildingStats = {
  floors: number;
  leasable: number;
  validN: number;
  rent: number;
  occ: number;
  com: number;
  pipe: number;
  occValid: number;
  available: number | null;
  occPct: number | null;
};

/** Occupancy is only meaningful on a leasable floor with recorded, positive rentable capacity. */
export const capValid = (f: Floor): boolean => f.leasable && f.rentableSeats != null && f.rentableSeats > 0;

function invalidReason(f: Floor): string | null {
  if (!f.leasable) return 'Not leasable';
  if (f.rentableSeats == null) return 'Rentable capacity not recorded';
  if (f.rentableSeats <= 0) return 'Rentable capacity is zero';
  return null;
}

export function floorStats(s: Snapshot, floor: Floor, asOf: string): FloorStats {
  let occ = 0;
  let com = 0;
  let pipe = 0;
  for (const al of s.allocations) {
    if (al.floorId !== floor.id) continue;
    const st = stageOf(s, al);
    if (st === 'agreement_signed') {
      if (activeOn(al, asOf)) occ += al.workstations;
      else if (al.startDate > asOf) com += al.workstations;
    } else if (st && (!al.endDate || al.endDate >= asOf)) {
      pipe += al.workstations;
    }
  }
  const valid = capValid(floor);
  const rent = floor.rentableSeats ?? 0;
  return {
    valid,
    occ,
    com,
    pipe,
    rentable: valid ? rent : null,
    available: valid ? Math.max(rent - occ, 0) : null,
    free: valid ? Math.max(rent - occ - com, 0) : null,
    occPct: valid ? occ / rent : null,
    over: valid && occ + com > rent ? occ + com - rent : 0,
    reason: invalidReason(floor),
  };
}

export function buildingStats(s: Snapshot, building: Building, asOf: string): BuildingStats {
  const fs = floorsOf(s, building);
  let occ = 0;
  let com = 0;
  let pipe = 0;
  let rent = 0;
  let validN = 0;
  let occValid = 0;
  for (const f of fs) {
    const st = floorStats(s, f, asOf);
    occ += st.occ;
    com += st.com;
    pipe += st.pipe;
    if (st.valid) {
      rent += f.rentableSeats ?? 0;
      validN++;
      occValid += st.occ;
    }
  }
  return {
    floors: fs.length,
    leasable: fs.filter((f) => f.leasable).length,
    validN,
    rent,
    occ,
    com,
    pipe,
    occValid,
    available: rent ? Math.max(rent - occValid, 0) : null,
    occPct: rent ? occValid / rent : null,
  };
}

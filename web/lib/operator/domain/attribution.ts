import { activeOn } from './dates';
import type { Agreement, Snapshot } from './types';

/**
 * REQ-05: an agreement's contract value is counted ONCE, then attributed to floors by
 * seat share. Ported verbatim from the demo (`monthlyValue`, `attribution`).
 */

/** Monthly value of an agreement: seats × price, ÷3 when billed quarterly. Null without a price or billing period. */
export function monthlyValue(a: Agreement): number | null {
  if (a.pricePerWs == null || !a.billing) return null;
  return (a.workstations * a.pricePerWs) / (a.billing === 'quarterly' ? 3 : 1);
}

export type AttributionRow = {
  agreement: Agreement;
  value: number | null;
  seats: number;
  attributed: number | null;
  notAttributed: number | null;
  overAllocated: boolean;
};

export type Attribution = {
  /** Attributed monthly revenue per floor id. */
  floorRev: Record<string, number>;
  rows: AttributionRow[];
  current: number;
  attributed: number;
  notAttributed: number;
  unpriced: number;
  inForce: number;
};

export function attribution(s: Snapshot, asOf: string): Attribution {
  const floorRev: Record<string, number> = {};
  const rows: AttributionRow[] = [];
  let current = 0;
  let attributed = 0;
  let notAttributed = 0;
  let unpriced = 0;
  let inForce = 0;

  for (const a of s.agreements) {
    if (a.stage !== 'agreement_signed' || !activeOn(a, asOf)) continue;
    inForce++;
    const v = monthlyValue(a);
    const als = s.allocations.filter((x) => x.agreementId === a.id && activeOn(x, asOf));
    const seats = als.reduce((sum, x) => sum + x.workstations, 0);
    if (v == null) {
      unpriced++;
      rows.push({ agreement: a, value: null, seats, attributed: null, notAttributed: null, overAllocated: seats > a.workstations });
      continue;
    }
    current += v;
    const scale = seats > a.workstations ? a.workstations / seats : 1;
    let att = 0;
    for (const x of als) {
      const part = v * (x.workstations / a.workstations) * scale;
      floorRev[x.floorId] = (floorRev[x.floorId] || 0) + part;
      att += part;
    }
    attributed += att;
    notAttributed += v - att;
    rows.push({ agreement: a, value: v, seats, attributed: att, notAttributed: v - att, overAllocated: seats > a.workstations });
  }
  return { floorRev, rows, current, attributed, notAttributed, unpriced, inForce };
}

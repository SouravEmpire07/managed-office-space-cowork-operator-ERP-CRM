import { attribution, monthlyValue } from '../domain/attribution';
import { capValid, floorStats } from '../domain/capacity';
import { activeOn, addMonths } from '../domain/dates';
import { buildingFinance } from '../domain/finance';
import { inr } from '../domain/format';
import { byId } from '../domain/lookup';
import { STAGES } from '../domain/stages';
import type { Snapshot } from '../domain/types';
import { reportsView } from './reports';
import { rawValue } from './table';

/**
 * Self-checks for the Storage and safety page (demo: `runSelfChecks`). They run the key
 * rules against an IN-MEMORY copy of the snapshot: nothing here can write to the database,
 * so production data cannot change.
 */
export type Check = { name: string; pass: boolean; detail: string };

const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;

export function runSelfChecks(snapshot: Snapshot, asOf: string): Check[] {
  const before = JSON.stringify(snapshot);
  const T = clone(snapshot);
  const out: Check[] = [];
  const ok = (name: string, pass: boolean, detail: string) => out.push({ name, pass, detail });

  // REQ-05: one agreement, counted once, however many buildings it spans.
  const att = attribution(T, asOf);
  const sumV = T.agreements
    .filter((a) => a.stage === 'agreement_signed' && activeOn(a, asOf) && monthlyValue(a) != null)
    .reduce((s, a) => s + (monthlyValue(a) as number), 0);
  const multi = T.agreements.filter((a) =>
    new Set(T.allocations.filter((x) => x.agreementId === a.id).map((x) => byId(T.floors, x.floorId)?.buildingId)).size > 1);
  const fsum = Object.values(att.floorRev).reduce((s, v) => s + v, 0);
  ok(
    'REQ-05 · A multi-building agreement is counted once',
    Math.abs(att.current - sumV) < 1 && Math.abs(fsum + att.notAttributed - att.current) < 1,
    `${multi.length} agreement(s) span several buildings. Revenue ${inr(att.current)} = sum of agreement values ${inr(sumV)}; floors ${inr(fsum)} + not attributed ${inr(att.notAttributed)}.`,
  );

  // REQ-07: no occupancy figure without a valid rentable capacity.
  const bad = T.floors.filter((f) => !capValid(f));
  ok(
    'REQ-07 · No occupancy without rentable capacity',
    bad.every((f) => { const st = floorStats(T, f, asOf); return st.occPct === null && st.available === null; }),
    `${bad.length} floor(s) without valid capacity return "not available" and are left out of totals.`,
  );

  // REQ-06: pipeline and future starts never count as current revenue.
  const target = T.floors.find(capValid);
  const client = T.clients[0];
  if (target && client) {
    const r0 = attribution(T, asOf).current;
    const base = { clientId: client.id, manager: null, endDate: null, pricePerWs: 9000, billing: 'monthly' as const, lockinMonths: null, noticeMonths: null, deposit: null, broker: null, brokerPct: null, escalationPct: null };
    T.agreements.push({ ...base, id: 'check-pipe', stage: 'prospect', signedDate: null, startDate: asOf, workstations: 50 });
    T.allocations.push({ id: 'check-pipe-al', agreementId: 'check-pipe', floorId: target.id, workstations: 50, startDate: asOf, endDate: null });
    ok('REQ-06 · Pipeline is never counted as revenue or occupancy', attribution(T, asOf).current === r0, 'Added a 50-seat prospect in the copy: revenue unchanged.');

    const c0 = floorStats(T, target, asOf).com;
    const start = addMonths(asOf, 3);
    const end = addMonths(asOf, 39);
    T.agreements.push({ ...base, id: 'check-future', stage: 'agreement_signed', signedDate: asOf, startDate: start, endDate: end, workstations: 10 });
    T.allocations.push({ id: 'check-future-al', agreementId: 'check-future', floorId: target.id, workstations: 10, startDate: start, endDate: end });
    ok(
      'REQ-06 · Signed future starts are committed, not current',
      attribution(T, asOf).current === r0 && floorStats(T, target, asOf).com === c0 + 10,
      'Added a signed agreement starting in 3 months: committed +10, revenue unchanged.',
    );
  } else {
    ok('REQ-06 · Pipeline is never counted as revenue or occupancy', true, 'No floor with capacity and no client yet: nothing to test.');
  }

  // REQ-09: a missing cost is "not available", never ₹0.
  const realAtt = attribution(snapshot, asOf);
  const noLease = snapshot.buildings.find((b) => buildingFinance(snapshot, b, asOf, realAtt).land == null);
  ok(
    'REQ-09 · Missing costs show as not available, never ₹0',
    !noLease || buildingFinance(snapshot, noLease, asOf, realAtt).contrib === null,
    noLease ? `${noLease.code}: landlord cost missing, contribution not available.` : 'Every building has landlord cost.',
  );

  // REQ-10: the total row of an export is the sum of the rows on screen.
  const fin = reportsView(snapshot, { asOf, city: null, buildingId: null, stages: [...STAGES], q: '' }, 'fin').tables[0];
  if (fin?.foot) {
    const rowSum = fin.rows.reduce((s, r) => { const v = rawValue(r.cells[2]); return s + (typeof v === 'number' ? v : 0); }, 0);
    const foot = rawValue(fin.foot[2]);
    ok(
      'REQ-10 · Export totals match the figures on screen',
      typeof foot === 'number' && Math.abs(rowSum - foot) <= fin.rows.length,
      `Revenue rows add up to ${inr(rowSum)}; total row ${typeof foot === 'number' ? inr(foot) : foot}; the export writes these same cells.`,
    );
  }

  // REQ-12: the checks worked on a copy.
  ok(
    'REQ-12 · Tests ran on a copy and did not change production data',
    JSON.stringify(snapshot) === before,
    'The checks ran on an in-memory copy that was thrown away. Nothing was written to the database.',
  );
  return out;
}

import type { ImportRow } from './domain/import';
import type { Snapshot, Stage } from './domain/types';

/**
 * A second pass over the preview, for rows the demo's `validateImport` leaves as Ready or Warning
 * but the database is certain to reject (its table constraints and column ranges). Those rows are
 * shown as "Will not be imported" and left out of the Import count, so the button never promises
 * more than the commit can deliver. `validateImport` itself stays untouched. Reasons use the same
 * wording as `op_commit_import`.
 */

export type BlockedRow = { row: ImportRow; reason: string };

function reasonOf(r: ImportRow, stage: Stage): string | null {
  const p = r.parsed;
  if ((stage === 'term_signed' || stage === 'agreement_signed') && !p.signedDate) return 'This stage needs an Agreement Signed Date.';
  if (p.signedDate && typeof p.startDate === 'string' && p.signedDate > p.startDate) return 'Agreement Signed Date is after the Start Date.';
  const numbers: [string, number | null][] = [
    ['Price/WS', p.pricePerWs], ['Lock-In Period', p.lockinMonths], ['Notice Period', p.noticeMonths],
    ['Security Deposit', p.deposit], ['Broker Percentage', p.brokerPct],
  ];
  for (const [label, v] of numbers) if (v != null && v < 0) return `${label} cannot be negative.`;
  if (p.brokerPct != null && p.brokerPct > 100) return 'Broker Percentage cannot be more than 100.';
  return null;
}

export const ALREADY_IMPORTED =
  'Already in your data: this client has an agreement at this stage with the same start date and the same seats on this floor. Importing it again would count the seats and revenue twice.';

/**
 * A row that matches an agreement ALREADY in the data (same client, stage, start date, and an
 * allocation of the same seats on the same floor). Re-importing a sheet after fixing its bad rows
 * is the normal flow, so the rows that went in the first time must be skipped, not doubled.
 * The commit SUMS the seats of rows that share a client, floor and start date into one allocation
 * (`op_commit_import`), so the comparison uses that same per-floor total, not the single row.
 */
const groupKey = (p: ImportRow['parsed']) => `${p.clientId}|${p.floorId}|${p.startDate}`;

function duplicateOf(r: ImportRow, stage: Stage, s: Pick<Snapshot, 'agreements' | 'allocations'>, seatsOnFloor: number): string | null {
  const p = r.parsed;
  if (!p.clientId || !p.floorId || typeof p.startDate !== 'string' || typeof p.workstations !== 'number') return null;
  const hit = s.agreements.some((a) =>
    a.clientId === p.clientId && a.stage === stage && a.startDate === p.startDate
    && s.allocations.some((x) => x.agreementId === a.id && x.floorId === p.floorId && x.workstations === seatsOnFloor));
  return hit ? ALREADY_IMPORTED : null;
}

export function splitImportable(
  rows: ImportRow[], stage: Stage, s?: Pick<Snapshot, 'agreements' | 'allocations'>,
): { importable: ImportRow[]; blocked: BlockedRow[] } {
  const importable: ImportRow[] = [];
  const blocked: BlockedRow[] = [];
  // Seats the sheet would put on each (client, floor, start) once the commit sums its rows.
  const totals = new Map<string, number>();
  for (const row of rows) {
    if (row.status === 'error' || typeof row.parsed.workstations !== 'number') continue;
    const k = groupKey(row.parsed);
    totals.set(k, (totals.get(k) ?? 0) + row.parsed.workstations);
  }
  for (const row of rows) {
    if (row.status === 'error') continue;
    const reason = reasonOf(row, stage) ?? (s ? duplicateOf(row, stage, s, totals.get(groupKey(row.parsed)) ?? 0) : null);
    if (reason) blocked.push({ row, reason });
    else importable.push(row);
  }
  return { importable, blocked };
}

/** The sample sheet exists to show the preview; its rows use realistic codes and must never be committed. */
export const SAMPLE_NOTE = 'The sample sheet is for preview only and cannot be imported.';
export const canCommitSource = (src: { sample?: boolean } | null): boolean => !!src && !src.sample;

/**
 * The note for a file whose bytes were imported before. It may only offer to continue while the
 * Import button has rows to send; with none left the button is disabled, and saying "you can
 * still continue" beside it contradicts the screen.
 */
export const seenNote = (day: string, importable: number): string =>
  `Already imported on ${day}. ${importable > 0 ? 'You can still continue.' : 'Nothing in it is left to import.'}`;

import { addMonths, daysBetween, lockinEndFrom } from './dates';
import { byId } from './lookup';
import type { Snapshot } from './types';

/**
 * Lease-tracker events: client lock-in ends, notice deadlines, agreement ends and starts,
 * escalations; landlord-lease lock-in ends, escalations and notice deadlines. Window: one month
 * before the as-of date to the horizon. Ported verbatim from the demo (`events`).
 */

export type TrackerEvent = {
  date: string;
  type: string;
  who: string;
  ref: string;
  kind: 'agreement' | 'lease';
  days: number;
};

/** First yearly anniversary of `start` strictly after `asOf`. */
function nextAnniversary(start: string, asOf: string): string {
  let x = addMonths(start, 12);
  while (x <= asOf) x = addMonths(x, 12);
  return x;
}

export function events(s: Snapshot, asOf: string, horizonDays = 180): TrackerEvent[] {
  const ev: Omit<TrackerEvent, 'days'>[] = [];
  for (const a of s.agreements) {
    if (a.stage !== 'agreement_signed') continue;
    const who = byId(s.clients, a.clientId)?.name ?? '?';
    const push = (date: string, type: string) => ev.push({ date, type, who, ref: a.id, kind: 'agreement' });
    if (a.lockinMonths && a.startDate) { const end = lockinEndFrom(a.startDate, a.lockinMonths); if (end) push(end, 'Client lock-in ends'); }
    if (a.endDate && a.noticeMonths) push(addMonths(a.endDate, -a.noticeMonths), 'Client notice deadline');
    if (a.endDate) push(a.endDate, 'Agreement ends');
    if (a.startDate > asOf) push(a.startDate, 'Agreement starts');
    if (a.escalationPct && a.startDate) {
      const x = nextAnniversary(a.startDate, asOf);
      if (!a.endDate || x <= a.endDate) push(x, `Client escalation +${a.escalationPct}%`);
    }
  }
  for (const l of s.leases) {
    const b = byId(s.buildings, l.buildingId);
    const who = `${l.landlord} · ${b ? b.code : ''}`;
    const push = (date: string, type: string) => ev.push({ date, type, who, ref: l.id, kind: 'lease' });
    // Same date the building page shows (one source of truth: month-end clamped, see dates.ts).
    if (l.lockinMonths) { const end = lockinEndFrom(l.startDate, l.lockinMonths); if (end) push(end, 'Landlord lock-in ends'); }
    if (l.escalationPct) push(nextAnniversary(l.startDate, asOf), `Landlord rent escalation +${l.escalationPct}%`);
    if (l.endDate && l.noticeMonths) push(addMonths(l.endDate, -l.noticeMonths), 'Landlord notice deadline');
  }
  const from = addMonths(asOf, -1);
  const to = addMonths(asOf, horizonDays / 30);
  return ev
    .filter((e) => e.date >= from && e.date <= to)
    .map((e) => ({ ...e, days: daysBetween(asOf, e.date) }))
    .sort((p, q) => (p.date < q.date ? -1 : 1));
}

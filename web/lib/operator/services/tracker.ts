import { events, type TrackerEvent } from '../domain/events';
import { byId } from '../domain/lookup';
import type { Snapshot } from '../domain/types';
import { type Filters, filteredBuildings } from '../filters';
import { routes } from '../routes';
import { date, num, type Stat, stat, type Table, text } from './table';

/** Lease tracker: twelve months of lock-ins, notices, escalations, starts and ends. Demo: `P.tracker`. */

export const whenLabel = (days: number) => (days < 0 ? `${Math.abs(days)} days ago` : days === 0 ? 'today' : `in ${days} days`);
/** Landlord events carry "Landlord · CODE" from the domain; on screen it reads with a comma. */
export const whoLabel = (who: string) => who.replace(/ · /g, ", ");

export type TrackerView = { stats: Stat[]; tables: Table[]; events: TrackerEvent[] };

/** A tracker event plus the page that fixes it (agreement, or the building's lease tab). */
export type LinkedEvent = TrackerEvent & { href: string };

/**
 * Events for the buildings the filter keeps, each with its link. The Lease tracker and the
 * overview's "Needs attention" both read this, so they always list the same events.
 */
export function trackerEvents(s: Snapshot, f: Filters, horizonDays = 365): LinkedEvent[] {
  const cids = new Set(filteredBuildings(s, f).map((b) => b.id));
  return events(s, f.asOf, horizonDays)
    .filter((e) => {
      if (e.kind === 'lease') return cids.has(byId(s.leases, e.ref)?.buildingId ?? '');
      return s.allocations.some((x) => x.agreementId === e.ref && cids.has(byId(s.floors, x.floorId)?.buildingId ?? ''));
    })
    .map((e) => ({
      ...e,
      href: e.kind === 'lease' ? routes.building(byId(s.leases, e.ref)!.buildingId, 'lease') : routes.agreement(e.ref),
    }));
}

export function trackerView(s: Snapshot, f: Filters): TrackerView {
  const ev = trackerEvents(s, f);
  return {
    stats: [
      stat('Due in 30 days', 'num', ev.filter((e) => e.days >= 0 && e.days <= 30).length, { tone: 'risk' }),
      stat('Due in 31–90 days', 'num', ev.filter((e) => e.days > 30 && e.days <= 90).length, { tone: 'pipe' }),
      stat('Later this year', 'num', ev.filter((e) => e.days > 90).length),
      stat('Passed last month', 'num', ev.filter((e) => e.days < 0).length),
    ],
    tables: [{
      id: 'tracker',
      title: 'Lease tracker',
      headers: [{ label: 'Date' }, { label: 'Due' }, { label: 'Event' }, { label: 'Client / landlord' }],
      rows: ev.map((e) => ({ href: e.href, cells: [date(e.date), { ...num(e.days), display: whenLabel(e.days) }, text(e.type), { ...text(e.who), display: whoLabel(e.who) }] })),
      foot: null,
    }],
    events: ev,
  };
}

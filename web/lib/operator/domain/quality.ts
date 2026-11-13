import { attribution } from './attribution';
import { floorStats } from './capacity';
import { activeOn } from './dates';
import { buildingFinance } from './finance';
import { floorCode } from './codes';
import { byId } from './lookup';
import type { Snapshot } from './types';

/**
 * Data-quality findings, with the demo's checks, severities and messages (`dataIssues`).
 * `target` names the record to open; the service layer turns it into a URL.
 */

export type IssueTarget = { kind: 'building' | 'agreement'; id: string };
export type Issue = {
  sev: 'bad' | 'warn' | 'info';
  area: 'Floor' | 'Agreement' | 'Building';
  ref: string;
  msg: string;
  target: IssueTarget;
};

export function dataIssues(s: Snapshot, asOf: string): Issue[] {
  const out: Issue[] = [];

  for (const f of s.floors) {
    const code = floorCode(byId(s.buildings, f.buildingId), f);
    const target: IssueTarget = { kind: 'building', id: f.buildingId };
    const add = (sev: Issue['sev'], msg: string) => out.push({ sev, area: 'Floor', ref: code, msg, target });
    if (f.leasable && f.rentableSeats == null) add('warn', 'Billable seats not recorded: occupancy and availability are not calculated for this floor.');
    if (f.totalSeats != null && f.rentableSeats != null && f.rentableSeats > f.totalSeats) add('bad', 'Billable seats are higher than total seats.');
    if (f.carpetArea != null && f.chargeableArea != null && f.carpetArea > f.chargeableArea) add('warn', 'Carpet area is larger than chargeable area.');
    const st = floorStats(s, f, asOf);
    if (st.over) add('bad', `Signed seats exceed billable seats by ${st.over}.`);
    if (!f.leasable && s.allocations.some((x) => x.floorId === f.id)) add('bad', 'Seats are allocated on a floor marked not leasable.');
  }

  for (const a of s.agreements) {
    const name = byId(s.clients, a.clientId)?.name ?? a.id;
    const target: IssueTarget = { kind: 'agreement', id: a.id };
    const add = (sev: Issue['sev'], msg: string) => out.push({ sev, area: 'Agreement', ref: name, msg, target });
    if (a.stage === 'agreement_signed' && a.pricePerWs == null) add('warn', 'No price per seat: its revenue is not available, never counted as ₹0.');
    else if (a.stage === 'agreement_signed' && !a.billing) add('warn', 'No billing cycle (monthly or quarterly): its revenue is not available, never counted as ₹0.');
    const seats = s.allocations.filter((x) => x.agreementId === a.id).reduce((sum, x) => sum + x.workstations, 0);
    if (seats > a.workstations) add('bad', `Allocations (${seats}) exceed contracted seats (${a.workstations}).`);
    if (a.stage === 'agreement_signed' && seats < a.workstations) {
      add('info', `${a.workstations - seats} contracted seat(s) not allocated to a floor: that share of revenue is "not attributed".`);
    }
    if (a.endDate && a.endDate < a.startDate) add('bad', 'End date is before start date.');
  }

  for (const b of s.buildings) {
    const target: IssueTarget = { kind: 'building', id: b.id };
    const add = (sev: Issue['sev'], msg: string) => out.push({ sev, area: 'Building', ref: b.code, msg, target });
    // Rent and lock-in live only on the landlord lease, so a building without one in force has
    // neither (and no landlord cost). The old "building figure differs from lease/floors" checks
    // are gone: there is no second copy left to disagree.
    if (!s.leases.some((l) => l.buildingId === b.id && activeOn(l, asOf))) {
      add('info', 'No landlord lease in force: rent, lock-in and landlord cost are not available. Add it on the Landlord lease tab.');
    }
  }

  const att = attribution(s, asOf);
  for (const b of s.buildings) {
    const target: IssueTarget = { kind: 'building', id: b.id };
    const f = buildingFinance(s, b, asOf, att);
    if (f.landWhy) out.push({ sev: 'warn', area: 'Building', ref: b.code, msg: `${f.landWhy}: landlord cost and contribution not available.`, target });
    if (f.opWhy) out.push({ sev: 'info', area: 'Building', ref: b.code, msg: `${f.opWhy}: contribution not available.`, target });
  }
  return out;
}

/**
 * The demo's seed data as a domain Snapshot — the shared fixture for unit tests.
 * IDs are kept as the demo's own ids ('c1', 'f2', 'a1', …) so golden comparisons
 * and hand-calculated expectations can name records directly.
 */
import seed from '../__golden__/seed.json';
import type { Billing, Snapshot, Stage } from '../domain/types';

type Seed = typeof seed;

/** The demo calls Agreement signed `signed`; everything else keeps its code. */
export const stageFromDemo = (s: string): Stage => (s === 'signed' ? 'agreement_signed' : (s as Stage));

const n = (v: unknown): number | null => (v == null ? null : Number(v));
const str = (v: unknown): string | null => (v == null || v === '' ? null : String(v));

export function fromDemoSeed(d: Seed): Snapshot {
  return {
    buildings: d.centres.map((c) => ({
      id: c.id, code: c.code, name: c.name, city: c.city, region: str(c.region),
      microMarket: str(c.microMarket), address: str(c.address), handoverRent: n(c.handoverRent),
      currentRent: n(c.currentRent), lockinEnd: str(c.lockinEnd), lockinStatus: str(c.lockinStatus),
      totalArea: n(c.totalArea), totalSeats: n(c.totalSeats), avgPrice: n(c.avgPrice),
      targetPrice: n(c.targetPrice), currentRevenue: n(c.currentRevenue), parkingSlots: n(c.parkingSlots),
      parkingCost: n(c.parkingCost), parkingRevenue: n(c.parkingRevenue),
    })),
    floors: d.floors.map((f) => ({
      id: f.id, buildingId: f.centre, label: String(f.label), level: n(f.level), type: str(f.type),
      leasable: Boolean(f.leasable), totalSeats: n(f.total), rentableSeats: n(f.rentable),
      targetSeats: n(f.target), chargeableArea: n(f.chargeable), carpetArea: n(f.carpet),
    })),
    clients: d.clients.map((c) => ({ id: c.id, name: c.name, alias: c.alias, industry: str(c.industry) })),
    agreements: d.agreements.map((a) => ({
      id: a.id, clientId: a.client, stage: stageFromDemo(a.stage), manager: str(a.manager),
      signedDate: str(a.signed), startDate: a.start, endDate: str(a.end), workstations: Number(a.ws),
      pricePerWs: n(a.price), billing: (str(a.billing) as Billing | null), lockinMonths: n(a.lockin),
      noticeMonths: n(a.notice), deposit: n(a.deposit), broker: str(a.broker), brokerPct: n(a.brokerPct),
      escalationPct: n(a.escalation),
    })),
    allocations: d.allocations.map((x) => ({
      id: x.id, agreementId: x.agreement, floorId: x.floor, workstations: Number(x.ws),
      startDate: x.start, endDate: str(x.end),
    })),
    leases: d.leases.map((l) => ({
      id: l.id, buildingId: l.centre, landlord: l.landlord, startDate: l.start, endDate: str(l.end),
      lockinMonths: n(l.lockin), noticeMonths: n(l.notice), rent: n(l.rent), cam: n(l.cam),
      escalationPct: n(l.escalation),
    })),
    costs: d.costs.map((o) => ({
      id: o.id, buildingId: o.centre, category: o.category, description: str(o.desc),
      amount: n(o.amount), startDate: o.start, endDate: str(o.end),
    })),
    charges: d.charges.map((h) => ({
      id: h.id, agreementId: h.agreement, floorId: h.floor, category: h.category,
      description: str(h.desc), amount: n(h.amount), startDate: h.start, endDate: str(h.end),
    })),
  };
}

/** A fresh copy each call, so a test may mutate its snapshot freely. */
export function demoSnapshot(): Snapshot {
  return fromDemoSeed(structuredClone(seed));
}

/**
 * Replaces generated ids and foreign keys with natural keys (building code, floor code,
 * client alias, …) so a snapshot loaded from the database can be compared with the fixture.
 */
export function stripIds(s: Snapshot): unknown {
  const bCode = new Map(s.buildings.map((b) => [b.id, b.code]));
  const fKey = new Map(s.floors.map((f) => [f.id, `${bCode.get(f.buildingId)}/${f.label}`]));
  const cAlias = new Map(s.clients.map((c) => [c.id, c.alias]));
  const aKey = new Map(s.agreements.map((a) => [a.id, `${cAlias.get(a.clientId)}/${a.startDate}/${a.stage}/${a.workstations}`]));
  const sort = <T>(xs: T[]) => [...xs].sort((p, q) => JSON.stringify(p).localeCompare(JSON.stringify(q)));
  const drop = <T extends { id: string }>({ id: _id, ...rest }: T) => rest;
  return {
    buildings: sort(s.buildings.map(drop)),
    floors: sort(s.floors.map((f) => ({ ...drop(f), buildingId: bCode.get(f.buildingId) }))),
    clients: sort(s.clients.map(drop)),
    agreements: sort(s.agreements.map((a) => ({ ...drop(a), clientId: cAlias.get(a.clientId) }))),
    allocations: sort(s.allocations.map((x) => ({ ...drop(x), agreementId: aKey.get(x.agreementId), floorId: fKey.get(x.floorId) }))),
    leases: sort(s.leases.map((l) => ({ ...drop(l), buildingId: bCode.get(l.buildingId) }))),
    costs: sort(s.costs.map((o) => ({ ...drop(o), buildingId: bCode.get(o.buildingId) }))),
    charges: sort(s.charges.map((h) => ({ ...drop(h), agreementId: aKey.get(h.agreementId), floorId: fKey.get(h.floorId) }))),
  };
}

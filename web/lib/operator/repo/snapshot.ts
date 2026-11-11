import type { SupabaseClient } from '@supabase/supabase-js';
import type { Snapshot } from '@/lib/operator/domain/types';
import type {
  Database, OpAgreement, OpAllocation, OpBuilding, OpClient, OpClientCharge, OpFloor, OpLease, OpOperatingCost,
} from '@/types/operator';

/**
 * Repository: loads one company's whole Workspace portfolio. The ONLY reader of the
 * op_* data tables. Every query names the company explicitly — platform staff can read
 * every tenant under RLS, so relying on RLS alone would leak other companies' rows.
 */

type Db = SupabaseClient<Database>;

export type SnapshotRows = {
  buildings: OpBuilding[];
  floors: OpFloor[];
  clients: OpClient[];
  agreements: OpAgreement[];
  allocations: OpAllocation[];
  leases: OpLease[];
  costs: OpOperatingCost[];
  charges: OpClientCharge[];
};

/** Postgres numerics may arrive as strings; null stays null. */
const n = (v: unknown): number | null => (v == null ? null : Number(v));

export function toSnapshot(r: SnapshotRows): Snapshot {
  return {
    buildings: r.buildings.map((b) => ({
      id: b.id, code: b.code, name: b.name, city: b.city, region: b.region, microMarket: b.micro_market,
      address: b.address, handoverRent: n(b.handover_rent), currentRent: n(b.current_rent), lockinEnd: b.lockin_end,
      lockinStatus: b.lockin_status, totalArea: n(b.total_area), totalSeats: n(b.total_seats), avgPrice: n(b.avg_price),
      targetPrice: n(b.target_price), currentRevenue: n(b.current_revenue), parkingSlots: n(b.parking_slots),
      parkingCost: n(b.parking_cost), parkingRevenue: n(b.parking_revenue),
    })),
    floors: r.floors.map((f) => ({
      id: f.id, buildingId: f.building_id, label: f.label, level: n(f.level), type: f.type, leasable: f.leasable,
      totalSeats: n(f.total_seats), rentableSeats: n(f.rentable_seats), targetSeats: n(f.target_seats),
      chargeableArea: n(f.chargeable_area), carpetArea: n(f.carpet_area),
    })),
    clients: r.clients.map((c) => ({ id: c.id, name: c.name, alias: c.alias, industry: c.industry })),
    agreements: r.agreements.map((a) => ({
      id: a.id, clientId: a.client_id, stage: a.stage, manager: a.manager, signedDate: a.signed_date,
      startDate: a.start_date, endDate: a.end_date, workstations: Number(a.workstations), pricePerWs: n(a.price_per_ws),
      billing: a.billing, lockinMonths: n(a.lockin_months), noticeMonths: n(a.notice_months), deposit: n(a.deposit),
      broker: a.broker, brokerPct: n(a.broker_pct), escalationPct: n(a.escalation_pct),
    })),
    allocations: r.allocations.map((x) => ({
      id: x.id, agreementId: x.agreement_id, floorId: x.floor_id, workstations: Number(x.workstations),
      startDate: x.start_date, endDate: x.end_date,
    })),
    leases: r.leases.map((l) => ({
      id: l.id, buildingId: l.building_id, landlord: l.landlord, startDate: l.start_date, endDate: l.end_date,
      lockinMonths: n(l.lockin_months), noticeMonths: n(l.notice_months), rent: n(l.rent), cam: n(l.cam),
      escalationPct: n(l.escalation_pct),
    })),
    costs: r.costs.map((o) => ({
      id: o.id, buildingId: o.building_id, category: o.category, description: o.description, amount: n(o.amount),
      startDate: o.start_date, endDate: o.end_date,
    })),
    charges: r.charges.map((h) => ({
      id: h.id, agreementId: h.agreement_id, floorId: h.floor_id, category: h.category, description: h.description,
      amount: n(h.amount), startDate: h.start_date, endDate: h.end_date,
    })),
  };
}

const TABLES = {
  buildings: 'op_buildings',
  floors: 'op_floors',
  clients: 'op_clients',
  agreements: 'op_agreements',
  allocations: 'op_allocations',
  leases: 'op_leases',
  costs: 'op_operating_costs',
  charges: 'op_client_charges',
} as const;

/** Eight parallel selects, each filtered by company. Throws if any query fails — a partial portfolio would show wrong figures. */
export async function loadSnapshot(db: Db, companyId: string): Promise<Snapshot> {
  const keys = Object.keys(TABLES) as (keyof typeof TABLES)[];
  const results = await Promise.all(keys.map((k) => db.from(TABLES[k]).select('*').eq('company_id', companyId)));
  const rows = {} as Record<keyof typeof TABLES, unknown[]>;
  results.forEach((res, i) => {
    if (res.error) throw new Error(`${TABLES[keys[i]]}: ${res.error.message}`);
    rows[keys[i]] = res.data ?? [];
  });
  return toSnapshot(rows as unknown as SnapshotRows);
}

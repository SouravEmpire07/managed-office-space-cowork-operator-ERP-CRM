import { describe, expect, test } from 'vitest';
import type { OpAgreement, OpFloor } from '@/types/operator';
import { loadSnapshot, toSnapshot } from './snapshot';

const base = { company_id: 'co', created_at: '', updated_at: '' };
const empty = { buildings: [], floors: [], clients: [], agreements: [], allocations: [], leases: [], costs: [], charges: [] };

describe('toSnapshot', () => {
  test('maps snake_case rows to domain shapes and keeps nulls', () => {
    const floor: OpFloor = {
      ...base, id: 'f1', building_id: 'b1', label: 'G', level: 0, type: 'Amenity', leasable: false,
      total_seats: null, rentable_seats: null, target_seats: null, chargeable_area: 6200, carpet_area: 5100,
    };
    const s = toSnapshot({ ...empty, floors: [floor] });
    expect(s.floors[0]).toEqual({
      id: 'f1', buildingId: 'b1', label: 'G', level: 0, type: 'Amenity', leasable: false,
      totalSeats: null, rentableSeats: null, targetSeats: null, chargeableArea: 6200, carpetArea: 5100,
    });
  });
  test('numeric strings from Postgres become numbers', () => {
    const a = {
      ...base, id: 'a1', client_id: 'c1', stage: 'agreement_signed', manager: null, signed_date: '2025-03-10',
      start_date: '2025-04-01', end_date: null, workstations: 94, price_per_ws: '9000.00', billing: 'monthly',
      lockin_months: 12, notice_months: 3, deposit: '1692000.00', broker: null, broker_pct: null,
      escalation_pct: '5.000', capacity_override_reason: null,
    } as unknown as OpAgreement;
    const s = toSnapshot({ ...empty, agreements: [a] });
    expect(s.agreements[0]).toMatchObject({ pricePerWs: 9000, deposit: 1692000, escalationPct: 5, endDate: null });
  });
});

describe('loadSnapshot', () => {
  test('filters every table by company and throws on a query error', async () => {
    const calls: { table: string; col: string; val: string }[] = [];
    const db = {
      from: (table: string) => ({
        select: () => ({
          eq: async (col: string, val: string) => {
            calls.push({ table, col, val });
            return table === 'op_leases' ? { data: null, error: { message: 'boom' } } : { data: [], error: null };
          },
        }),
      }),
    };
    await expect(loadSnapshot(db as never, 'co-1')).rejects.toThrow('op_leases: boom');
    expect(calls.map((c) => c.table).sort()).toEqual([
      'op_agreements', 'op_allocations', 'op_buildings', 'op_client_charges', 'op_clients', 'op_floors', 'op_leases', 'op_operating_costs',
    ]);
    expect(calls.every((c) => c.col === 'company_id' && c.val === 'co-1')).toBe(true);
  });
});

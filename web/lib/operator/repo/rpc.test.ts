import { describe, expect, test } from 'vitest';
import { mapPgError } from './rpc';

describe('mapPgError', () => {
  test('a business error maps onto its field with the fix', () => {
    expect(mapPgError({
      code: 'P0001', message: 'Over rentable capacity on BLR02-F01 by 5.', details: 'override_reason',
      hint: 'Reduce seats, or give a reason to save anyway.',
    })).toEqual({
      field: 'override_reason', message: 'Over rentable capacity on BLR02-F01 by 5.',
      fix: 'Reduce seats, or give a reason to save anyway.',
    });
  });

  test('blocked deletes of a parent become a sentence plus a fix', () => {
    expect(mapPgError({ code: '23503', message: '…' }, 'op_buildings')).toMatchObject({
      field: '_', message: 'This building still has floors — delete them first.',
      fix: 'Open the Floors tab to remove them.',
    });
    expect(mapPgError({ code: '23503', message: '…' }, 'op_clients')).toMatchObject({ message: 'This client still has agreements — delete them first.' });
    expect(mapPgError({ code: '23503', message: '…' }, 'op_floors')).toMatchObject({ message: 'This floor still has seats allocated — remove them first.' });
  });

  test('a duplicate maps to the unique field of the table', () => {
    expect(mapPgError({ code: '23505', message: 'dup' }, 'op_buildings')).toMatchObject({ field: 'code' });
    expect(mapPgError({ code: '23505', message: 'dup' }, 'op_clients')).toMatchObject({ field: 'alias' });
    expect(mapPgError({ code: '23505', message: 'dup' }, 'op_floors')).toMatchObject({ field: 'label' });
  });

  test('the cross-tenant guard message is translated, not shown raw', () => {
    const p = mapPgError({ code: 'P0001', message: 'op:cross_tenant_floor' });
    expect(p).toMatchObject({ field: 'alloc' });
    expect(JSON.stringify(p)).not.toContain('op:');
  });

  test('a blocked delete names the actual blocker, by foreign key', () => {
    const fk = (c: string, t: string) => ({ code: '23503', message: `update or delete on table "x" violates foreign key constraint "${c}" on table "${t}"` });
    expect(mapPgError(fk('op_leases_building_id_fkey', 'op_leases'), 'op_buildings', 'delete'))
      .toMatchObject({ message: 'This building still has a landlord lease — delete it first.' });
    expect(mapPgError(fk('op_operating_costs_building_id_fkey', 'op_operating_costs'), 'op_buildings', 'delete'))
      .toMatchObject({ message: 'This building still has operating costs — delete them first.' });
    expect(mapPgError(fk('op_client_charges_floor_id_fkey', 'op_client_charges'), 'op_floors', 'delete'))
      .toMatchObject({ message: 'This floor still has charges — delete them first.' });
    expect(mapPgError(fk('op_floors_building_id_fkey', 'op_floors'), 'op_floors', 'save'))
      .toEqual({ toast: 'Something went wrong — nothing was saved.' });
  });
  test('anything else is a toast', () => {
    expect(mapPgError({ code: '57014', message: 'timeout' })).toEqual({ toast: 'Something went wrong — nothing was saved.' });
    expect(mapPgError({ message: 'fetch failed' })).toEqual({ toast: 'Something went wrong — nothing was saved.' });
  });
});

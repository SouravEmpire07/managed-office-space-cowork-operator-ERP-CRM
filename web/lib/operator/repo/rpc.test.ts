import { describe, expect, test, vi } from 'vitest';
import { mapPgError } from './rpc';

describe('mapPgError', () => {
  test('a business error maps onto its field with the fix', () => {
    expect(mapPgError({
      code: 'P0001', message: 'Over billable seats on BLR02-F01 by 5.', details: 'override_reason',
      hint: 'Reduce seats, or give a reason to save anyway.',
    })).toEqual({
      field: 'override_reason', message: 'Over billable seats on BLR02-F01 by 5.',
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
  test('an expired sign-in says to refresh, instead of the generic toast', () => {
    const expired = { toast: 'Your sign-in expired — nothing was saved. Refresh the page and save again.' };
    expect(mapPgError({ code: 'PGRST303', message: 'JWT expired' }, 'op_buildings', 'save')).toEqual(expired);
    expect(mapPgError({ code: 'PGRST301', message: 'JWT expired' })).toEqual(expired);
    expect(mapPgError({ message: 'JWT expired' })).toEqual(expired);
  });
  test('a column missing from the database (migration not applied) says so plainly', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const want = { toast: 'The database needs an update before this can be saved — nothing was saved. Ask an admin to apply the latest migration.' };
      expect(mapPgError({ code: 'PGRST204', message: "Could not find the 'lease_start' column of 'op_buildings' in the schema cache" }, 'op_buildings', 'save')).toEqual(want);
      expect(mapPgError({ code: '42703', message: 'column "lease_start" does not exist' }, 'op_buildings', 'save')).toEqual(want);
    } finally {
      spy.mockRestore();
    }
  });
  test('a request that never reached the database says so', () => {
    const offline = { toast: 'Could not reach the database — nothing was saved. Check your connection and try again.' };
    expect(mapPgError({ message: 'TypeError: Failed to fetch' })).toEqual(offline);
    expect(mapPgError({ message: 'fetch failed' })).toEqual(offline);
    expect(mapPgError({ message: 'NetworkError when attempting to fetch resource.' })).toEqual(offline);
  });
  test('anything else is the generic toast, and the raw error is logged for diagnosis', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      expect(mapPgError({ code: '57014', message: 'timeout' }, 'op_buildings')).toEqual({ toast: 'Something went wrong — nothing was saved.' });
      expect(spy).toHaveBeenCalledWith('[workspace] unmapped database error', 'op_buildings', expect.objectContaining({ code: '57014', message: 'timeout' }));
    } finally {
      spy.mockRestore();
    }
  });
});

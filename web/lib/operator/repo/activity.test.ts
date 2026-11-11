import { describe, expect, test } from 'vitest';
import { changedKeys } from './activity';

describe('changedKeys', () => {
  test('lists only fields whose values changed, ignoring bookkeeping columns', () => {
    expect(changedKeys(
      { id: '1', name: 'Old', alias: 'NWA', updated_at: 'a' },
      { id: '1', name: 'New', alias: 'NWA', updated_at: 'b' },
    )).toEqual(['name']);
  });
  test('handles inserts and deletes (one side missing)', () => {
    expect(changedKeys(null, { id: '1', name: 'X' })).toEqual(['name']);
    expect(changedKeys({ name: 'X' }, null)).toEqual(['name']);
  });
});

import { describe, expect, test } from 'vitest';
import { demoSnapshot } from '../__fixtures__/demo';
import { parseFilters } from '../filters';
import { clientsView } from './clients';

const f = parseFilters({}, demoSnapshot(), '2026-11-12');

describe('clients table', () => {
  test('rows are ordered by client name, whatever order the database returned them in', () => {
    const s = demoSnapshot();
    const shuffled = { ...s, clients: [...s.clients].reverse() };
    const names = clientsView(shuffled, f).tables[0].rows.map((r) => r.cells[0].value as string);
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b, 'en', { sensitivity: 'base' })));
  });

  test('a client with no agreements says so in the manager column instead of "Not available"', () => {
    const s = demoSnapshot();
    const fresh = { ...s, clients: [...s.clients, { id: 'c-new', name: 'Aurora Biotech', alias: 'ABT', industry: 'Biotech' }] };
    const row = clientsView(fresh, f).tables[0].rows.find((r) => r.cells[0].value === 'Aurora Biotech')!;
    expect(row.cells[2].value).toBe('No agreement yet');
  });

  test('a client WITH agreements keeps its real manager names', () => {
    const rows = clientsView(demoSnapshot(), f).tables[0].rows;
    const withManager = rows.find((r) => typeof r.cells[2].value === 'string' && r.cells[2].value !== 'No agreement yet');
    expect(withManager).toBeDefined();
  });
});

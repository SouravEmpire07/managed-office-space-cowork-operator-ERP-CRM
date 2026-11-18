import { describe, expect, test } from 'vitest';
import { filterControlsFor } from './filters';

const show = (path: string, tab: string | null = null) => [...filterControlsFor(path, tab).controls].sort();

describe('filterControlsFor — the bar shows only the filters a screen reads', () => {
  test('list screens with search get every filter they use', () => {
    expect(show('/admin/workspace/clients')).toEqual(['asOf', 'place', 'search', 'stages']);
    expect(show('/admin/workspace/agreements/')).toEqual(['asOf', 'place', 'search', 'stages']);
    expect(show('/admin/workspace/buildings')).toEqual(['asOf', 'place', 'search']);
  });

  test('detail screens ignore city/building and search', () => {
    expect(show('/admin/workspace/buildings/abc')).toEqual(['asOf']);
    expect(show('/admin/workspace/agreements/abc')).toEqual(['asOf']);
    expect(show('/admin/workspace/clients/abc')).toEqual(['asOf', 'stages']);
  });

  test('tabs decide stages and place where only some tabs read them', () => {
    expect(show('/admin/workspace/finance')).toEqual(['asOf', 'place', 'stages']);
    expect(show('/admin/workspace/finance', 'forecast')).toEqual(['asOf', 'place', 'stages']);
    expect(show('/admin/workspace/finance', 'pnl')).toEqual(['asOf', 'place']);
    expect(show('/admin/workspace/reports')).toEqual(['asOf', 'place']);
    expect(show('/admin/workspace/reports', 'pipe')).toEqual(['asOf', 'stages']);
  });

  test('an unknown ?tab behaves like the page: it falls back to the first tab', () => {
    expect(show('/admin/workspace/finance', 'nonsense')).toEqual(show('/admin/workspace/finance', 'overview'));
    expect(show('/admin/workspace/reports', 'nonsense')).toEqual(show('/admin/workspace/reports', 'fin'));
  });

  test('overview, tracker and quality', () => {
    expect(show('/admin/workspace')).toEqual(['asOf', 'place']);
    expect(show('/admin/workspace/tracker')).toEqual(['asOf', 'place']);
    expect(show('/admin/workspace/quality')).toEqual(['asOf']);
  });

  test('screens that read no filters show none', () => {
    for (const p of ['import', 'settings', 'reqs']) expect(show(`/admin/workspace/${p}`)).toEqual([]);
  });

  test('search hint follows what the screen searches', () => {
    expect(filterControlsFor('/admin/workspace/buildings', null).searchHint).toBe('Search buildings, cities');
  });
});

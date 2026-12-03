import { describe, expect, test } from 'vitest';
import { demoSnapshot } from '../__fixtures__/demo';
import { parseFilters } from '../filters';
import { hrefWith } from '../nav';
import { overviewView } from './overview';
import { trackerView } from './tracker';

const AS_OF = '2026-11-04';

describe('overview "Needs attention"', () => {
  test('lists only events for the buildings the filter keeps, like the Lease tracker', () => {
    const s = demoSnapshot();
    const all = overviewView(s, parseFilters({}, s, AS_OF)).attention.events;
    expect(all.length).toBeGreaterThan(0);
    for (const city of [...new Set(s.buildings.map((b) => b.city))]) {
      const f = parseFilters({ city }, s, AS_OF);
      const want = trackerView(s, f).events.filter((e) => e.days >= 0 && e.days <= 90).slice(0, 5);
      expect(overviewView(s, f).attention.events).toEqual(want);
    }
  });
  test('with a filter set, a lease item still opens the lease tab and keeps the filters', () => {
    const s = demoSnapshot();
    const f = parseFilters({}, s, AS_OF);
    const lease = trackerView(s, f).events.find((e) => e.kind === 'lease')!;
    const url = new URL(hrefWith(lease.href, 'city=Pune&as_of=2026-11-04'), 'http://x');
    expect(url.searchParams.get('tab')).toBe('lease');
    expect(url.searchParams.get('city')).toBe('Pune');
    expect(url.searchParams.get('as_of')).toBe('2026-11-04');
    expect(url.href.split('?')).toHaveLength(2);
  });
  test('every item links to the agreement or the building lease tab that fixes it', () => {
    const s = demoSnapshot();
    for (const e of overviewView(s, parseFilters({}, s, AS_OF)).attention.events) {
      expect(e.href).toMatch(e.kind === 'lease' ? /\/buildings\/[^/]+\?tab=lease$/ : /\/agreements\/[^/]+$/);
    }
  });
});

describe('hrefWith', () => {
  test('adds filters and a tab to a plain path', () => {
    expect(hrefWith('/w/finance', 'city=Pune', 'pnl')).toBe('/w/finance?city=Pune&tab=pnl');
    expect(hrefWith('/w/finance', '')).toBe('/w/finance');
  });
  test('merges into a path that already has a query instead of adding a second "?"', () => {
    expect(hrefWith('/w/buildings/b1?tab=lease', 'city=Pune')).toBe('/w/buildings/b1?tab=lease&city=Pune');
    expect(hrefWith('/w/buildings/b1?tab=lease', '')).toBe('/w/buildings/b1?tab=lease');
  });
});

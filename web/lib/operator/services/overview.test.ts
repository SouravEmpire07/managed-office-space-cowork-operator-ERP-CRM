import { describe, expect, test } from 'vitest';
import { demoSnapshot } from '../__fixtures__/demo';
import { parseFilters } from '../filters';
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
  test('every item links to the agreement or the building lease tab that fixes it', () => {
    const s = demoSnapshot();
    for (const e of overviewView(s, parseFilters({}, s, AS_OF)).attention.events) {
      expect(e.href).toMatch(e.kind === 'lease' ? /\/buildings\/[^/]+\?tab=lease$/ : /\/agreements\/[^/]+$/);
    }
  });
});

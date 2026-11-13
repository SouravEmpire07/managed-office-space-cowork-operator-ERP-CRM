import { describe, expect, test } from 'vitest';
import { demoSnapshot } from './__fixtures__/demo';
import { toPdf, toXlsx } from './export';
import { hasOperatorFeature } from './feature';
import { filterControlsFor, filterLine, filteredBuildings, parseFilters, serialiseFilters } from './filters';
import { isWorkspacePath, ownsPath, withFilters, WORKSPACE_ROOT } from './nav';
import { logEvent } from './repo/rpc';
import { date, exportValue, money, num, pct, rawValue, stage, stageCode, text } from './services/table';
import type { Table } from './services/table';

const TODAY = '2026-11-04';
const s = demoSnapshot();

describe('filters', () => {
  test('garbage falls back to defaults and unknown stages are dropped', () => {
    expect(parseFilters({ as_of: 'garbage', building: 'nope', stages: 'loi,bogus' }, s, TODAY))
      .toEqual({ asOf: TODAY, city: null, buildingId: null, stages: ['loi'], q: '' });
  });
  test('impossible dates fall back to today; no stages means all five', () => {
    expect(parseFilters({ as_of: '2026-02-31' }, s, TODAY).asOf).toBe(TODAY);
    expect(parseFilters({}, s, TODAY).stages).toHaveLength(5);
  });
  test('valid values are kept, arrays take their first value', () => {
    expect(parseFilters({ as_of: '2027-03-15', city: 'Bengaluru', building: 'c3', q: [' priya ', 'x'] }, s, TODAY))
      .toMatchObject({ asOf: '2027-03-15', city: 'Bengaluru', buildingId: 'c3', q: 'priya' });
    expect(parseFilters({ city: 'Atlantis' }, s, TODAY).city).toBeNull();
  });
  test('serialising omits defaults and round-trips', () => {
    expect(serialiseFilters(parseFilters({}, s, TODAY), TODAY)).toBe('');
    const f = parseFilters({ as_of: '2027-03-15', city: 'Pune', stages: 'loi,prospect' }, s, TODAY);
    expect(serialiseFilters(f, TODAY)).toBe('as_of=2027-03-15&city=Pune&stages=prospect%2Cloi');
    expect(parseFilters(Object.fromEntries(new URLSearchParams(serialiseFilters(f, TODAY))), s, TODAY)).toEqual(f);
  });
  test('city and building narrow the buildings like the demo', () => {
    expect(filteredBuildings(s, parseFilters({ city: 'Bengaluru' }, s, TODAY)).map((b) => b.code)).toEqual(['BLR01', 'BLR02']);
    expect(filteredBuildings(s, parseFilters({ building: 'c3' }, s, TODAY)).map((b) => b.code)).toEqual(['HYD01']);
  });
  test('the export filter line describes the filters the screen applies', () => {
    const f = parseFilters({ building: 'c3', stages: 'agreement_signed', q: 'priya' }, s, TODAY);
    expect(filterLine(f, s, filterControlsFor('/admin/workspace/clients', null)))
      .toBe('As of 04 Nov 2026 · City: All · Building: HYD01 · Stages: Agreement signed · Search: "priya"');
  });
  test('a filter carried over in the URL is not printed where the screen ignores it', () => {
    const f = parseFilters({ building: 'c3', stages: 'agreement_signed', q: 'priya' }, s, TODAY);
    expect(filterLine(f, s, filterControlsFor('/admin/workspace/reports', 'fin'))).toBe('As of 04 Nov 2026 · City: All · Building: HYD01');
    expect(filterLine(f, s, filterControlsFor('/admin/workspace/reports', 'pipe'))).toBe('As of 04 Nov 2026 · Stages: Agreement signed');
    expect(filterLine(f, s, filterControlsFor('/admin/workspace/buildings/x', null))).toBe('As of 04 Nov 2026');
  });
});

describe('feature flag', () => {
  test('off unless the subscription says on', () => {
    expect(hasOperatorFeature(null)).toBe(false);
    expect(hasOperatorFeature({ operator_enabled: false })).toBe(false);
    expect(hasOperatorFeature({ operator_enabled: true })).toBe(true);
  });
});

describe('nav helpers', () => {
  test('workspace paths and active items', () => {
    expect(isWorkspacePath(WORKSPACE_ROOT)).toBe(true);
    expect(isWorkspacePath('/admin/workspace/finance')).toBe(true);
    expect(isWorkspacePath('/admin/workspaces')).toBe(false);
    expect(ownsPath('/admin/workspace', '/admin/workspace/finance')).toBe(false);
    expect(ownsPath('/admin/workspace', '/admin/workspace')).toBe(true);
    expect(ownsPath('/admin/workspace/buildings', '/admin/workspace/buildings/c1')).toBe(true);
  });
  test('workspace links carry only the filter parameters', () => {
    expect(withFilters('/admin/workspace/finance', '?as_of=2026-11-04&tab=pnl&city=Pune'))
      .toBe('/admin/workspace/finance?as_of=2026-11-04&city=Pune');
    expect(withFilters('/admin/workspace', '')).toBe('/admin/workspace');
  });
});

describe('table cells', () => {
  test('raw values follow the demo export rules', () => {
    expect(rawValue(money(1234.6))).toBe(1235);
    expect(rawValue(num(41.4))).toBe(41);
    expect(rawValue(pct(0.60417))).toBe(60.4);
    expect(rawValue(money(null))).toBe('Not available');
    expect(rawValue(text(''))).toBe('Not available');
    expect(rawValue(stage('loi'))).toBe('LOI done');
    expect(rawValue(stageCode('agreement_signed'))).toBe('agreement_signed');
    expect(rawValue(date('2026-11-04'))).toBe('04 Nov 2026');
  });
  test('export values are what a person reads', () => {
    expect(exportValue(stage('term_signed'))).toBe('Term sheet signed');
    expect(exportValue(money(null))).toBe('Not available');
  });
});

describe('export files', () => {
  const t: Table = { id: 't', title: 'T', headers: [{ label: 'A' }, { label: 'B' }], rows: [{ cells: [text('x, "y"'), money(null)] }], foot: null };
  test('PDF export produces a PDF file', async () => {
    const blob = await toPdf(t, 'As of 04 Nov 2026');
    expect(blob.type).toBe('application/pdf');
    expect(new TextDecoder('latin1').decode((await blob.arrayBuffer()).slice(0, 5))).toBe('%PDF-');
  });
  test('Excel export produces a non-empty workbook', async () => {
    const blob = await toXlsx(t, 'As of 04 Nov 2026');
    expect(blob.size).toBeGreaterThan(0);
  });
});

describe('logEvent', () => {
  test('calls op_log_event with the company, action and details, and never throws', async () => {
    const calls: unknown[] = [];
    const ok = await logEvent({ rpc: async (...a: unknown[]) => { calls.push(a); return { error: null }; } } as never, 'co', 'export', { table: 't' });
    expect(ok).toBe(true);
    expect(calls).toEqual([['op_log_event', { p_company: 'co', p_action: 'export', p_details: { table: 't' } }]]);
    const failed = await logEvent({ rpc: async () => ({ error: { message: 'nope' } }) } as never, 'co', 'export', {});
    expect(failed).toBe(false);
  });
});

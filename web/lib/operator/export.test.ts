import { describe, expect, test } from 'vitest';
import { pdfSafe, toPdf } from './export';
import type { Table } from './services/table';

const table = (cells: Table['rows'][number]['cells'], headers: Table['headers'] = cells.map((_, i) => ({ label: `Col ${i}` }))): Table => ({
  id: 't',
  title: 'Clients',
  headers,
  rows: [{ cells }],
  foot: null,
});

describe('pdfSafe (Helvetica is Latin-1 only)', () => {
  test('rupee amounts become "Rs."', () => {
    expect(pdfSafe('₹10,20,000')).toBe('Rs. 10,20,000');
    expect(pdfSafe('−₹45,600')).toBe('-Rs. 45,600');
  });
  test('dashes, arrows and smart quotes become plain equivalents', () => {
    expect(pdfSafe('Clients — Workspace')).toBe('Clients - Workspace');
    expect(pdfSafe('01 Nov 2026 → 31 Oct 2029')).toBe('01 Nov 2026 to 31 Oct 2029');
    expect(pdfSafe('‘Zenith’ “Ltd”')).toBe('\'Zenith\' "Ltd"');
  });
  test('Latin-1 accents survive; anything else is "?" rather than garbage', () => {
    expect(pdfSafe('Zoë Café')).toBe('Zoë Café');
    expect(pdfSafe('बेंगलुरु')).toBe('????????');
  });
});

/** jsPDF writes uncompressed text streams by default, so the drawn strings are readable in the bytes. */
const pdfText = async (blob: Blob) => new TextDecoder('latin1').decode(await blob.arrayBuffer());

describe('toPdf', () => {
  test('a real PDF with title, filter line, headers and the figures as the screen shows them', async () => {
    const t = table(
      [{ kind: 'text', value: 'Vertex Software Labs' }, { kind: 'money', value: 1020000 }, { kind: 'pct', value: 1.133 }, { kind: 'money', value: null }],
      [{ label: 'Client' }, { label: 'Current revenue / month', numeric: true }, { label: 'Achieved', numeric: true }, { label: 'Target revenue / month', numeric: true }],
    );
    const raw = await pdfText(await toPdf(t, 'Showing: As of 13 Nov 2026 · City: All'));
    expect(raw.startsWith('%PDF-')).toBe(true);
    expect(raw).toContain('Clients - Workspace');
    expect(raw).toContain('Showing: As of 13 Nov 2026');
    expect(raw).toContain('Current revenue / month');
    expect(raw).toContain('Vertex Software Labs');
    expect(raw).toContain('Rs. 10,20,000');
    expect(raw).toContain('113.3%');
    expect(raw).toContain('Not available'); // a missing figure is never printed as 0
    expect(raw).toContain('Page 1 of 1');
    expect(raw).not.toContain('{total_pages}');
  });

  test('totals row is included', async () => {
    const t: Table = { ...table([{ kind: 'money', value: 100 }]), foot: [{ kind: 'money', value: 6283800 }] };
    expect(await pdfText(await toPdf(t, 'All'))).toContain('Rs. 62,83,800');
  });

  test('wide tables (more than 6 columns) are landscape, narrow ones portrait', async () => {
    const wide = table(Array.from({ length: 9 }, (_, i) => ({ kind: 'num' as const, value: i })));
    const narrow = table([{ kind: 'num', value: 1 }]);
    // A4 in points: 841.89 × 595.28 (jsPDF writes long decimals, so match the leading digits).
    expect(await pdfText(await toPdf(wide, 'All'))).toMatch(/\/MediaBox \[0 0 841\.8\d* 595\.2\d*\]/);
    expect(await pdfText(await toPdf(narrow, 'All'))).toMatch(/\/MediaBox \[0 0 595\.2\d* 841\.8\d*\]/);
  });

  test('long tables break across pages with correct "Page x of y" and the totals only at the end', async () => {
    const t: Table = {
      id: 'long', title: 'Long', headers: [{ label: 'Client' }, { label: 'Seats', numeric: true }],
      rows: Array.from({ length: 120 }, (_, i) => ({ cells: [{ kind: 'text' as const, value: `Client ${i + 1}` }, { kind: 'num' as const, value: i + 1 }] })),
      foot: [{ kind: 'text', value: 'Total' }, { kind: 'num', value: 7260 }],
    };
    const raw = await pdfText(await toPdf(t, 'All'));
    const pages = [...new Set(raw.match(/Page \d+ of \d+/g) ?? [])];
    expect(pages.length).toBeGreaterThan(1);
    expect(pages.every((p) => p.endsWith(`of ${pages.length}`))).toBe(true);
    expect(raw).toContain('Client 120');
    expect(raw.match(/\(Total\) Tj/g)?.length).toBe(1); // showFoot: 'lastPage'
    expect(raw.match(/\(Client\) Tj/g)?.length).toBe(pages.length); // header repeats on every page
  });

  test('an empty table says so instead of producing a blank page', async () => {
    const t: Table = { ...table([{ kind: 'text', value: 'x' }]), rows: [] };
    expect(await pdfText(await toPdf(t, 'All'))).toContain('Nothing matches the current filters.');
  });
});

import { NOT_AVAILABLE } from './domain/format';
import { cellText, exportValue, type Table } from './services/table';

/**
 * Export files are built in the browser from the exact Table on screen, so a file can never
 * disagree with the page. Two formats:
 *   - PDF (for people): the figures exactly as the screen shows them, title + filter line on top,
 *     totals row bold, page numbers.
 *   - Excel (for data): raw numbers, same layout as the demo's `doExport` (title line, filter
 *     line, blank line, header, rows, totals).
 */

function matrix(t: Table, filterLine: string): (string | number)[][] {
  const body = t.rows.map((r) => r.cells.map(exportValue));
  if (t.foot) body.push(t.foot.map(exportValue));
  return [[`${t.title} — Workspace`], [filterLine], [], t.headers.map((h) => h.label), ...body];
}

export async function toXlsx(t: Table, filterLine: string): Promise<Blob> {
  const XLSX = await import('xlsx');
  const ws = XLSX.utils.aoa_to_sheet(matrix(t, filterLine));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, t.title.slice(0, 30) || 'Sheet1');
  const out = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
  return new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}

/**
 * The PDF's built-in Helvetica only covers Latin-1, and has no ₹ glyph (it would print as a
 * stray symbol). Map the characters this app actually uses to safe equivalents; anything else
 * outside Latin-1 becomes "?" rather than garbage.
 */
const PDF_SAFE: Record<string, string> = {
  '\u20b9': 'Rs. ', '\u2212': '-', '\u2013': '-', '\u2014': '-', '\u2192': 'to', '\u2026': '...',
  '\u2018': "'", '\u2019': "'", '\u201c': '"', '\u201d': '"', '\u00a0': ' ', '\u202f': ' ', '\u2022': '\u00b7',
};

export function pdfSafe(s: string): string {
  return s
    .replace(/[\u20b9\u2212\u2013\u2014\u2192\u2026\u2018\u2019\u201c\u201d\u00a0\u202f\u2022]/g, (ch) => PDF_SAFE[ch])
    .replace(/Rs\. {2,}/g, 'Rs. ')
    .replace(/[^\x00-\xff]/g, '?');
}

const pdfCell = (c: Table['rows'][number]['cells'][number]) => pdfSafe(cellText(c) ?? NOT_AVAILABLE);

/** One PDF per table: landscape when the table is wide, every cell centred (as on screen), page x of y. */
export async function toPdf(t: Table, filterLine: string): Promise<Blob> {
  const [{ jsPDF }, { autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')]);
  const doc = new jsPDF({ orientation: t.headers.length > 6 ? 'landscape' : 'portrait', unit: 'pt', format: 'a4' });
  const width = doc.internal.pageSize.getWidth();
  const margin = 36;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text(pdfSafe(`${t.title} - Workspace`), margin, 42);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(90);
  const filter = doc.splitTextToSize(pdfSafe(filterLine), width - margin * 2) as string[];
  doc.text(filter, margin, 58);
  doc.setTextColor(0);

  const totalPages = '{total_pages}';
  autoTable(doc, {
    startY: 58 + filter.length * 11 + 8,
    head: [t.headers.map((h) => pdfSafe(h.label))],
    body: t.rows.length ? t.rows.map((r) => r.cells.map(pdfCell)) : [[{ content: 'Nothing matches the current filters.', colSpan: t.headers.length }]],
    foot: t.foot ? [t.foot.map(pdfCell)] : undefined,
    showFoot: 'lastPage',
    margin: { left: margin, right: margin, bottom: 40 },
    styles: { font: 'helvetica', halign: 'center', fontSize: 7.5, cellPadding: 3.5, overflow: 'linebreak', lineColor: [221, 226, 232], lineWidth: 0.4 },
    headStyles: { fillColor: [23, 32, 43], textColor: 255, fontStyle: 'bold' },
    footStyles: { fillColor: [238, 241, 245], textColor: 20, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [248, 249, 251] },
    didDrawPage: (data) => {
      doc.setFontSize(7.5);
      doc.setTextColor(120);
      doc.text(`Page ${data.pageNumber} of ${totalPages}`, width - margin, doc.internal.pageSize.getHeight() - 20, { align: 'right' });
      doc.setTextColor(0);
    },
  });
  if (typeof doc.putTotalPages === 'function') doc.putTotalPages(totalPages);
  return doc.output('blob');
}

/** `buildings_2026-11-04` style file name, like the demo. */
export const exportFileName = (t: Table, asOf: string): string =>
  `${t.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')}_${asOf}`;

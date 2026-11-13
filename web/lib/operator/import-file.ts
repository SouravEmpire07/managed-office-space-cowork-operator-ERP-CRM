import { COLS, parseSheet, type RawImportRow } from './domain/import';

/**
 * Browser-side file handling for the Excel import: hashing, reading the first sheet and the
 * blank template. SheetJS is loaded on demand (dynamic import), never in a page bundle.
 */

/** Lower-case hex SHA-256 of the bytes. */
export async function sha256Hex(buf: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', buf);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Reads the first sheet of an .xlsx / .csv into raw import rows. `cellDates: false` keeps date
 * cells as Excel serial numbers (converted with UTC arithmetic in `parseDate`), so nothing shifts
 * by a day in IST. `raw: true` keeps date-looking CSV text as text (SheetJS would read 01-12-2026 as
 * month-first, 12 January); CSV text is decoded as UTF-8 first (the rupee sign). `range: 0` starts at sheet row 1 even when the sheet's used range begins lower,
 * and blank rows are kept, so every row's number is its real Excel row.
 */
export async function readSheet(buf: ArrayBuffer): Promise<RawImportRow[]> {
  const XLSX = await import('xlsx');
  // A CSV is decoded as UTF-8 here (TextDecoder also drops a BOM) and handed to SheetJS as text.
  // Passing `codepage: 65001` instead made the BROWSER build of SheetJS — which ships without its
  // codepage tables — log "Codepage tables are not loaded" as a console error on every CSV.
  // Binary workbooks (.xlsx is a zip: "PK"; legacy .xls starts D0 CF) store Unicode themselves.
  const head = new Uint8Array(buf, 0, Math.min(2, buf.byteLength));
  const binary = (head[0] === 0x50 && head[1] === 0x4b) || (head[0] === 0xd0 && head[1] === 0xcf);
  const wb = binary
    ? XLSX.read(buf, { type: 'array', cellDates: false, raw: true })
    : XLSX.read(new TextDecoder('utf-8').decode(buf), { type: 'string', cellDates: false, raw: true });
  const sheet = wb.Sheets[wb.SheetNames[0]];
  if (!sheet) return [];
  const aoa = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, raw: true, defval: null, blankrows: true, range: 0 });
  return parseSheet(aoa);
}

/** The template: just the header row, in the order the importer documents. */
export async function templateBlob(): Promise<Blob> {
  const XLSX = await import('xlsx');
  const ws = XLSX.utils.aoa_to_sheet([COLS]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Import');
  const out = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
  return new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}

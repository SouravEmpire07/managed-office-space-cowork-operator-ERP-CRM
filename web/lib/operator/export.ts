import { exportValue, type Table } from './services/table';

/**
 * Export files are built in the browser from the exact Table on screen. Layout (demo
 * `doExport`): title line, filter line, blank line, header, rows, totals. CSV carries a
 * UTF-8 BOM so Excel opens ₹ and other non-ASCII text correctly.
 */

function matrix(t: Table, filterLine: string): (string | number)[][] {
  const body = t.rows.map((r) => r.cells.map(exportValue));
  if (t.foot) body.push(t.foot.map(exportValue));
  return [[`${t.title} — Workspace`], [filterLine], [], t.headers.map((h) => h.label), ...body];
}

const csvCell = (v: string | number) => {
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function toCsv(t: Table, filterLine: string): string {
  return `﻿${matrix(t, filterLine).map((row) => row.map(csvCell).join(',')).join('\n')}`;
}

export async function toXlsx(t: Table, filterLine: string): Promise<Blob> {
  const XLSX = await import('xlsx');
  const ws = XLSX.utils.aoa_to_sheet(matrix(t, filterLine));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, t.title.slice(0, 30) || 'Sheet1');
  const out = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
  return new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}

/** `buildings_2026-11-04` style file name, like the demo. */
export const exportFileName = (t: Table, asOf: string): string =>
  `${t.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')}_${asOf}`;

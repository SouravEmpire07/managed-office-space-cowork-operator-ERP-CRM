'use client';

import Link from 'next/link';
import { type ReactNode, useState } from 'react';
import { exportFileName, toPdf, toXlsx } from '@/lib/operator/export';
import { logEvent } from '@/lib/operator/repo/rpc';
import type { Table } from '@/lib/operator/services/table';
import { createBrowserClient } from '@/lib/operator/supabase/client';
import { cellNode, cellText, NotAvailable } from './cells';

/**
 * A Workspace table with PDF / Excel export. The export serialises exactly the Table
 * the screen shows, so a file can never disagree with the page; the filter line is
 * written at the top of the file. Each export is logged (best effort).
 */
type Props = {
  table: Table;
  filterLine: string;
  asOf: string;
  companyId: string;
  /** Heading shown above the table; defaults to the table's title. */
  heading?: string | null;
  empty?: string;
  /** A short line shown left of the export buttons (instead of a heading). */
  note?: ReactNode;
  /** Extra buttons shown before the export buttons. */
  extra?: ReactNode;
  /** Rows that carry an `id` become clickable and call this (owners: open the edit form). */
  onRow?: (id: string) => void;
};

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function DataTable({ table, filterLine, asOf, companyId, heading, empty = 'Nothing matches the current filters.', note, extra, onRow }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function exportAs(format: 'pdf' | 'xlsx') {
    setBusy(true);
    setError(null);
    try {
      const name = exportFileName(table, asOf);
      if (format === 'pdf') download(await toPdf(table, filterLine), `${name}.pdf`);
      else download(await toXlsx(table, filterLine), `${name}.xlsx`);
      void logEvent(createBrowserClient(), companyId, 'export', { table: table.id, format, rows: table.rows.length });
    } catch {
      setError(`The ${format === 'pdf' ? 'PDF' : 'Excel'} file could not be created. Try ${format === 'pdf' ? 'Excel' : 'PDF'} instead.`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <div className="op-table-bar">
        {note ? <p className="op-small op-muted m-0">{note}</p> : heading !== null ? <h3>{heading ?? table.title}</h3> : <span />}
        <div className="op-actions">
          {extra}
          <button type="button" className="ca-btn ca-btn-ghost ca-btn-sm" disabled={busy} onClick={() => exportAs('pdf')}>Export PDF</button>
          <button type="button" className="ca-btn ca-btn-ghost ca-btn-sm" disabled={busy} onClick={() => exportAs('xlsx')}>Export Excel</button>
        </div>
      </div>
      {error && <p role="alert" className="op-note">{error}</p>}
      <div className="op-table-wrap">
        <table className="op-table">
          <thead>
            <tr>{table.headers.map((h, i) => <th key={i} className={h.numeric ? 'op-num' : undefined}>{h.label}</th>)}</tr>
          </thead>
          <tbody>
            {table.rows.length === 0 && (
              <tr><td colSpan={table.headers.length} className="op-empty">{empty}</td></tr>
            )}
            {table.rows.map((r, ri) => (
              <tr
                key={ri}
                {...(onRow && r.id ? {
                  className: 'op-click', tabIndex: 0, title: 'Click to edit',
                  onClick: () => onRow(r.id as string),
                  onKeyDown: (e: React.KeyboardEvent) => { if (e.key === 'Enter') onRow(r.id as string); },
                } : {})}
              >
                {r.cells.map((c, ci) => {
                  const t = cellText(c);
                  const content = cellNode(c, table.headers[ci]?.label ?? '');
                  const href = c.href ?? (ci === 0 ? r.href : undefined);
                  return (
                    <td key={ci} className={table.headers[ci]?.numeric ? 'op-num' : undefined}>
                      {href && t != null ? <Link href={href}>{content}</Link> : content}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
          {table.foot && (
            <tfoot>
              <tr>
                {table.foot.map((c, ci) => {
                  const t = cellText(c);
                  return <td key={ci} className={table.headers[ci]?.numeric ? 'op-num' : undefined}>{t == null ? <NotAvailable /> : t}</td>;
                })}
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </div>
  );
}

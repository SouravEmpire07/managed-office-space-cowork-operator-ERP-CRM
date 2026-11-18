'use client';

import { useRouter } from 'next/navigation';
import { useMemo, useRef, useState } from 'react';
import { SAMPLE_ROWS, validateImport, type ImportRow, type RawImportRow } from '@/lib/operator/domain/import';
import { STAGES, STAGE_LABEL } from '@/lib/operator/domain/stages';
import type { Snapshot, Stage } from '@/lib/operator/domain/types';
import { canCommitSource, SAMPLE_NOTE, splitImportable } from '@/lib/operator/import-gate';
import { readSheet, sha256Hex, templateBlob } from '@/lib/operator/import-file';
import { commitImport, lastImportOf, logEvent, type ImportResult } from '@/lib/operator/repo/rpc';
import { createBrowserClient } from '@/lib/operator/supabase/client';
import { Badge } from './cells';
import KeyFigures from './KeyFigures';
import { toast } from './Toast';

/**
 * Excel import in three steps: choose a stage and a file, preview every row with its fix,
 * then confirm. Nothing is written until Confirm; the database re-checks each row then.
 */

type Source = { name: string; sha256: string; rows: RawImportRow[]; sample?: boolean };
type Filter = 'all' | 'ready' | 'warn' | 'error';

const STATUS_LABEL: Record<ImportRow['status'], string> = { ready: 'Ready', warn: 'Warning', error: 'Error' };
const FILTERS: { id: Filter; label: string }[] = [
  { id: 'all', label: 'All' }, { id: 'ready', label: 'Ready' }, { id: 'warn', label: 'Warnings' }, { id: 'error', label: 'Errors' },
];

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const day = (iso: string) =>
  new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });

export default function ImportWizard({ snapshot, companyId }: { snapshot: Snapshot; companyId: string }) {
  const router = useRouter();
  const fileInput = useRef<HTMLInputElement>(null);
  const submitting = useRef(false); // set synchronously: `busy` only changes after a re-render
  const [stage, setStage] = useState<Stage>('agreement_signed');
  const [src, setSrc] = useState<Source | null>(null);
  const [seen, setSeen] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>('all');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false); // a file is being dragged over the drop zone
  const [result, setResult] = useState<ImportResult | null>(null);
  // rows the preview left out, frozen at commit time (the snapshot refreshes afterwards)
  const [leftOut, setLeftOut] = useState<{ excel: number; message: string }[]>([]);

  const rows = useMemo(() => (src ? validateImport(src.rows, stage, snapshot) : []), [src, stage, snapshot]);
  const count = (s: ImportRow['status']) => rows.filter((r) => r.status === s).length;
  const { importable, blocked } = useMemo(() => splitImportable(rows, stage, snapshot), [rows, stage, snapshot]);
  const reasonOf = useMemo(() => new Map(blocked.map((b) => [b.row.excel, b.reason])), [blocked]);
  const shown = filter === 'all' ? rows : rows.filter((r) => r.status === filter);

  async function open(next: Source) {
    setError(null); setResult(null); setFilter('all'); setSeen(null);
    setSrc(next);
    setSeen(await lastImportOf(createBrowserClient(), companyId, next.sha256).catch(() => null));
  }

  async function onFile(file: File | undefined) {
    if (!file) return;
    setBusy(true); setError(null);
    try {
      const buf = await file.arrayBuffer();
      const parsed = await readSheet(buf);
      if (parsed.length === 0) {
        setError('No rows found. The first sheet needs a header row that includes "Centre Code".');
        return;
      }
      await open({ name: file.name, sha256: await sha256Hex(buf), rows: parsed });
    } catch {
      setError('That file could not be read. Choose an .xlsx or .csv file.');
    } finally {
      setBusy(false);
      if (fileInput.current) fileInput.current.value = '';
    }
  }

  async function loadSample() {
    setBusy(true);
    try {
      const bytes = new TextEncoder().encode(JSON.stringify(SAMPLE_ROWS));
      await open({ name: 'Sample sheet', sha256: await sha256Hex(bytes.buffer as ArrayBuffer), rows: SAMPLE_ROWS, sample: true });
    } finally {
      setBusy(false);
    }
  }

  async function downloadTemplate() {
    const url = URL.createObjectURL(await templateBlob());
    const a = document.createElement('a');
    a.href = url;
    a.download = 'import-template.xlsx';
    a.click();
    URL.revokeObjectURL(url);
  }

  async function confirm() {
    if (!src || !canCommitSource(src) || submitting.current) return;
    submitting.current = true;
    setBusy(true); setError(null);
    try {
      const db = createBrowserClient();
      const r = await commitImport(db, companyId, stage, importable, {
        name: src.name, sha256: src.sha256, ready: count('ready'), warning: count('warn'), error: count('error'),
      });
      if ('problem' in r) {
        setError(`${r.problem.message} ${r.problem.fix}`.trim());
        return;
      }
      setLeftOut([
        ...rows.filter((x) => x.status === 'error').map((x) => ({ excel: x.excel, message: x.findings.find((f) => f.sev === 'error')?.msg ?? 'Has an error.' })),
        ...blocked.map((b) => ({ excel: b.row.excel, message: b.reason })),
      ].sort((a, b) => a.excel - b.excel));
      setResult(r.result);
      toast('Import finished');
      void logEvent(db, companyId, 'import', {
        file: src.name, stage, committed: r.result.committed.length, skipped: r.result.skipped.length,
        agreements: r.result.agreements, clients: r.result.clients,
      });
      router.refresh();
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  function reset() {
    setSrc(null); setResult(null); setError(null); setSeen(null); setFilter('all');
  }

  const step = result && src ? 3 : src ? 2 : 1;
  const steps = (
    <div className="op-steps">
      {['1. Upload', '2. Preview and check', '3. Confirm'].map((label, k) => (
        <div key={label} data-state={k + 1 === step ? 'on' : k + 1 < step ? 'done' : undefined}>{label}</div>
      ))}
    </div>
  );

  if (result && src) {
    return (
      <div>
        {steps}
        <div className="op-callout" role="status">
          {plural(result.committed.length, 'row')} imported into {plural(result.agreements, 'agreement')}
          {result.clients > 0 ? `, with ${plural(result.clients, 'new client')}` : ''}.
        </div>
        {(result.skipped.length > 0 || leftOut.length > 0) && (
          <div className="op-panel">
            <h3>Not imported</h3>
            <ul className="op-list">
              {leftOut.map((x) => (
                <li key={`p${x.excel}`}><span>Row {x.excel}</span><span>{x.message}</span></li>
              ))}
              {result.skipped.map((s) => (
                <li key={`s${s.excel}`}><span>Row {s.excel}</span><span>{s.message}</span></li>
              ))}
            </ul>
          </div>
        )}
        <div className="op-actions mt-3.5"><button type="button" className="ca-btn ca-btn-ghost" onClick={reset}>Import another file</button></div>
      </div>
    );
  }

  if (!src) {
    return (
      <div>
        {steps}
        <div className="op-cols">
          <div>
            <div
              className="op-drop" data-over={over || undefined}
              onDragOver={(e) => { e.preventDefault(); setOver(true); }}
              onDragLeave={() => setOver(false)}
              onDrop={(e) => { e.preventDefault(); setOver(false); void onFile(e.dataTransfer.files?.[0]); }}
            >
              <p className="m-0 mb-1.5 font-medium">Drop a client sheet here</p>
              <p className="op-muted op-small m-0 mb-3">.xlsx or .csv · one row is one client&apos;s seats on one floor</p>
              <button type="button" className="ca-btn" disabled={busy} onClick={() => fileInput.current?.click()}>Choose file</button>
              <input
                ref={fileInput} type="file" accept=".xlsx,.xls,.csv" hidden disabled={busy}
                onChange={(e) => void onFile(e.target.files?.[0])}
              />
            </div>
            <label className="op-field mt-3.5" style={{ maxWidth: 320 }}>Stage for these rows
              <select className="op-input" value={stage} onChange={(e) => setStage(e.target.value as Stage)}>
                {STAGES.map((s) => <option key={s} value={s}>{STAGE_LABEL[s]}</option>)}
              </select>
            </label>
            {error && <p role="alert" className="op-form-error">{error}</p>}
          </div>
          <div className="op-panel">
            <h3>No file handy?</h3>
            <p className="op-small">Load a sample sheet with {SAMPLE_ROWS.length} rows, including mistakes, to see how each row is checked.</p>
            <div className="op-actions">
              <button type="button" className="ca-btn ca-btn-ghost" disabled={busy} onClick={() => void loadSample()}>Load sample sheet</button>
              <button type="button" className="ca-btn ca-btn-ghost op-btn-text" onClick={() => void downloadTemplate()}>Download template</button>
            </div>
            <p className="op-note">Checks include: building and floor exist, client alias format, whole-number seats, valid day-first dates, end after start, floor capacity, duplicates, and missing price (kept as not available).</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div>
      {steps}
      <div className="mb-3.5">
        <KeyFigures stats={[
          { key: 'rows', label: 'Rows read', kind: 'num', value: rows.length, sub: `${src.name} · stage ${STAGE_LABEL[stage]}` },
          { key: 'ready', label: 'Ready', kind: 'num', value: count('ready'), tone: 'ok' },
          { key: 'warn', label: 'Warnings', kind: 'num', value: count('warn'), tone: 'pipe', sub: 'will import' },
          { key: 'error', label: 'Blocking errors', kind: 'num', value: count('error'), tone: 'risk', sub: 'will be skipped' },
        ]} />
      </div>
      {seen && <p className="op-note" role="status">Already imported on {day(seen)}. You can still continue.</p>}
      {blocked.length > 0 && <p className="op-note">{plural(blocked.length, 'row')} marked &quot;Will not be imported&quot; {blocked.length === 1 ? 'is' : 'are'} left out as well.</p>}
      <div className="op-tabs" role="group" aria-label="Show rows">
        {FILTERS.map((f) => (
          <button key={f.id} type="button" className="op-tab op-tab-btn" aria-current={filter === f.id ? 'page' : undefined} onClick={() => setFilter(f.id)}>
            {f.label} ({f.id === 'all' ? rows.length : count(f.id)})
          </button>
        ))}
      </div>
      <div className="op-table-wrap">
        <table className="op-table">
          <thead>
            <tr>
              <th className="op-num">Excel row</th><th>Status</th><th>Building</th><th>Floor</th><th>Client</th>
              <th className="op-num">Seats</th><th className="op-num">Price / seat</th><th>Findings and suggested fix</th>
            </tr>
          </thead>
          <tbody>
            {shown.length === 0 && <tr><td colSpan={8} className="op-empty">No rows in this view.</td></tr>}
            {shown.map((r) => (
              <tr key={r.excel}>
                <td className="op-num">{r.excel}</td>
                <td>
                  {reasonOf.has(r.excel)
                    ? <Badge tone="risk">Will not be imported</Badge>
                    : <Badge tone={r.status === 'error' ? 'risk' : r.status === 'warn' ? 'pipe' : 'ok'}>{STATUS_LABEL[r.status]}</Badge>}
                </td>
                <td>{String(r.raw.code ?? '')}</td>
                <td>{String(r.raw.floor ?? '')}</td>
                <td>{String(r.raw.name || '') || r.parsed.alias}{r.raw.name && r.parsed.alias ? <span className="op-muted"> {r.parsed.alias}</span> : null}</td>
                <td className="op-num">{String(r.raw.ws ?? '')}</td>
                <td className="op-num">{String(r.raw.price ?? '') || <span className="op-na">Not available</span>}</td>
                <td className="op-wrap">
                  {reasonOf.has(r.excel) && <div>{reasonOf.get(r.excel)}</div>}
                  {r.findings.length === 0 && !reasonOf.has(r.excel) && <span className="op-muted">No issues</span>}
                  {r.findings.map((f, i) => (
                    <div key={i}>{f.msg}{f.fix ? <span className="op-muted"> Fix: {f.fix}</span> : null}</div>
                  ))}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {error && <p role="alert" className="op-form-error">{error}</p>}
      {src.sample && <p className="op-note" role="status">{SAMPLE_NOTE}</p>}
      <div className="op-actions mt-3.5">
        <button type="button" className="ca-btn ca-btn-ghost" onClick={reset}>Choose another file</button>
        {!src.sample && <button type="button" className="ca-btn" disabled={busy || importable.length === 0} onClick={() => void confirm()}>
          {busy ? 'Importing…' : `Import ${plural(importable.length, 'row')}`}
        </button>}
      </div>
    </div>
  );
}

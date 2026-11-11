'use client';

import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { DOC_CATEGORIES, guessCategory } from '@/lib/operator/domain/codes';
import { fdate } from '@/lib/operator/domain/dates';
import { count, inr } from '@/lib/operator/domain/format';
import { type ScanField, type ScanFinding, scanText } from '@/lib/operator/domain/scan';
import type { Building, DocCategory } from '@/lib/operator/domain/types';
import { deleteRow, insertRow, updateRow } from '@/lib/operator/repo/write';
import { DOCS_BUCKET, DOCS_MAX_BYTES, DOCS_MIME, uniqueName } from '@/lib/operator/storage';
import { createBrowserClient } from '@/lib/operator/supabase/client';
import { Badge } from './cells';
import { toast } from './Toast';

export type DocRow = {
  id: string; fileName: string; sizeBytes: number | null; category: DocCategory;
  createdAt: string; uploadedBy: string | null; scanned: boolean;
};

const ACCEPT = 'application/pdf,image/png,image/jpeg,image/webp';
const MAX_MB = DOCS_MAX_BYTES / 1024 / 1024;

export function fileSize(n: number | null): string {
  if (n == null) return '—';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

const addedOn = (iso: string) =>
  new Date(iso).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });

/** The database column behind each field a scan can fill. */
const COLUMN: Record<ScanField, string> = {
  name: 'name', code: 'code', address: 'address', city: 'city', microMarket: 'micro_market', handoverRent: 'handover_rent',
  currentRent: 'current_rent', lockinEnd: 'lockin_end', totalArea: 'total_area', totalSeats: 'total_seats', avgPrice: 'avg_price',
  targetPrice: 'target_price', currentRevenue: 'current_revenue', parkingSlots: 'parking_slots', parkingCost: 'parking_cost',
  parkingRevenue: 'parking_revenue',
};
const MONEY: ReadonlySet<ScanField> = new Set(['handoverRent', 'currentRent', 'avgPrice', 'targetPrice', 'currentRevenue', 'parkingCost', 'parkingRevenue']);

/** How a scanned or current value reads on screen. */
function showValue(field: ScanField | null, v: string | number | null | undefined): string {
  if (v == null || v === '') return 'Not set';
  if (field === 'lockinEnd') return fdate(String(v)) ?? String(v);
  if (typeof v === 'number') return (field && MONEY.has(field) ? inr(v) : count(v)) ?? String(v);
  return String(v);
}

type Scan = { docId: string; fileName: string; findings: ScanFinding[]; ticked: Set<number> };

/**
 * Building documents. `canEdit` (owner or staff) shows upload, the category select and
 * Remove. With "Scan files" ticked, a PDF is read in the browser after it uploads and the
 * building details it mentions are offered one by one; nothing changes until
 * "Use ticked values".
 */
export default function DocumentsTab({ docs, companyId, building, canEdit }: {
  docs: DocRow[];
  companyId: string;
  building: Building;
  canEdit: boolean;
}) {
  const buildingId = building.id;
  const [scanOn, setScanOn] = useState(true);
  const [scan, setScan] = useState<Scan | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  async function upload(file: File) {
    setError(null);
    if (!DOCS_MIME.test(file.type)) { setError('Only PDF, PNG, JPEG and WebP files can be added.'); return; }
    if (file.size > DOCS_MAX_BYTES) { setError(`That file is over ${MAX_MB} MB.`); return; }
    setBusy('upload');
    try {
      const db = createBrowserClient();
      // Row first, then the object, so a failed upload never leaves an orphaned file.
      const path = `${companyId}/operator/buildings/${buildingId}/${uniqueName(file)}`;
      const r = await insertRow(db, 'op_documents', {
        company_id: companyId, building_id: buildingId, file_name: file.name, size_bytes: file.size, mime: file.type,
        category: guessCategory(file.name), storage_path: path,
      });
      if ('problem' in r) { setError(`${r.problem.message} ${r.problem.fix}`.trim()); return; }
      if ('toast' in r) { setError(r.toast); return; }
      try {
        const res = await fetch('/api/operator/upload-url', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ path, contentType: file.type }),
        });
        if (!res.ok) throw new Error('sign');
        const { token } = (await res.json()) as { token: string };
        const up = await db.storage.from(DOCS_BUCKET).uploadToSignedUrl(path, token, file, { contentType: file.type });
        if (up.error) throw new Error('upload');
      } catch {
        await deleteRow(db, 'op_documents', r.id!, companyId);
        setError('The upload failed, so nothing was added. Try again.');
        return;
      }
      router.refresh();
      if (scanOn && r.id) await readFile(r.id, file);
    } finally {
      setBusy(null);
      if (input.current) input.current.value = '';
    }
  }

  /** Read the uploaded file for building details. A file that cannot be read is still stored. */
  async function readFile(docId: string, file: File) {
    setScan(null);
    setStatus('Reading the file…');
    const reader = await import('@/lib/operator/scan-file');
    try {
      const findings = scanText(await reader.extractText(file));
      if (!findings.length) { setStatus('No building details were found in that file. It is stored.'); return; }
      // Tick what differs from the building today; leave information-only rows unticked.
      const ticked = new Set<number>();
      findings.forEach((f, i) => { if (f.field && building[f.field] !== f.value) ticked.add(i); });
      setScan({ docId, fileName: file.name, findings, ticked });
      setStatus(null);
    } catch (e) {
      setStatus(e instanceof reader.NotReadable ? e.message : 'That file could not be read. It is stored.');
    }
  }

  async function useTicked() {
    if (!scan) return;
    const patch: Record<string, string | number> = {};
    scan.findings.forEach((f, i) => { if (f.field && scan.ticked.has(i)) patch[COLUMN[f.field]] = f.value; });
    if (!Object.keys(patch).length) { setScan(null); return; }
    setError(null);
    setBusy('scan');
    try {
      const db = createBrowserClient();
      const r = await updateRow(db, 'op_buildings', buildingId, patch, companyId);
      if ('problem' in r) { setError(`${r.problem.message} ${r.problem.fix}`.trim()); return; }
      if ('toast' in r) { setError(r.toast); return; }
      await updateRow(db, 'op_documents', scan.docId, { scanned: true }, companyId);
      setScan(null);
      toast('Building details updated from the document');
      router.refresh();
    } finally { setBusy(null); }
  }

  const toggle = (i: number) => setScan((p) => {
    if (!p) return p;
    const ticked = new Set(p.ticked);
    if (ticked.has(i)) ticked.delete(i); else ticked.add(i);
    return { ...p, ticked };
  });

  async function setCategory(id: string, category: string) {
    setError(null);
    setBusy(id);
    try {
      const r = await updateRow(createBrowserClient(), 'op_documents', id, { category }, companyId);
      if ('problem' in r) setError(`${r.problem.message} ${r.problem.fix}`.trim());
      else if ('toast' in r) setError(r.toast);
      router.refresh();
    } finally { setBusy(null); }
  }

  async function remove(d: DocRow) {
    if (!window.confirm(`Remove ${d.fileName}? This cannot be undone.`)) return;
    setError(null);
    setBusy(d.id);
    try {
      const res = await fetch(`/api/operator/docs/${d.id}`, { method: 'DELETE' });
      if (!res.ok) {
        const j = (await res.json().catch(() => null)) as { error?: string } | null;
        setError(j?.error ?? 'Could not remove that document.');
        return;
      }
      router.refresh();
    } finally { setBusy(null); }
  }

  return (
    <div>
      <div className="op-table-bar">
        <p className="op-small op-muted m-0">Lease deeds, floor plans, certificates and other files for this building. PDF, PNG, JPEG or WebP, up to {MAX_MB} MB.</p>
        {canEdit && (
          <div className="op-actions items-center">
            <label className="op-field op-check">
              <input type="checkbox" checked={scanOn} onChange={(e) => setScanOn(e.target.checked)} />
              Scan files for building details
            </label>
            <button type="button" className="ca-btn ca-btn-sm" disabled={busy === 'upload'} onClick={() => input.current?.click()}>
              {busy === 'upload' ? 'Uploading…' : 'Add documents'}
            </button>
            <input ref={input} type="file" accept={ACCEPT} hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void upload(f); }} />
          </div>
        )}
      </div>
      {error && <p role="alert" className="op-form-error">{error}</p>}
      {status && <p role="status" className="op-note">{status}</p>}
      {scan && (
        <div className="op-scan mb-3">
          <h3 className="m-0 text-[14px] font-semibold">Found in {scan.fileName}</h3>
          <p className="op-small mb-2 mt-0.5">Tick the values to use. Nothing changes until you choose &quot;Use ticked values&quot;.</p>
          <div className="op-table-wrap">
            <table className="op-table">
              <thead><tr><th /><th>Field</th><th>Found</th><th>Now</th><th>Where in the document</th></tr></thead>
              <tbody>
                {scan.findings.map((f, i) => (
                  <tr key={i}>
                    <td>{f.field && <input type="checkbox" aria-label={`Use ${f.label}`} checked={scan.ticked.has(i)} onChange={() => toggle(i)} />}</td>
                    <td className="font-medium">{f.label}</td>
                    <td>{showValue(f.field, f.value)}</td>
                    <td className="op-muted">{f.field ? showValue(f.field, building[f.field]) : ''}</td>
                    <td className="op-muted op-small">{f.snippet}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="op-actions mt-2.5">
            <button type="button" className="ca-btn" disabled={busy === 'scan' || scan.ticked.size === 0} onClick={() => void useTicked()}>Use ticked values</button>
            <button type="button" className="ca-btn ca-btn-ghost" onClick={() => setScan(null)}>Dismiss</button>
          </div>
        </div>
      )}
      <div className="op-table-wrap">
        <table className="op-table">
          <thead>
            <tr><th>Document</th><th>Type</th><th className="op-num">Size</th><th>Added</th><th>Uploaded by</th><th>Scanned</th>{canEdit && <th />}</tr>
          </thead>
          <tbody>
            {docs.length === 0 && <tr><td colSpan={canEdit ? 7 : 6} className="op-empty">No documents yet. Add the lease deed or a fact sheet, and scan it to fill in the building details.</td></tr>}
            {docs.map((d) => (
              <tr key={d.id}>
                <td>
                  <a href={`/api/operator/docs/${d.id}`} target="_blank" rel="noopener">{d.fileName}</a>
                </td>
                <td>
                  {canEdit ? (
                    <select className="op-input" aria-label={`Type of ${d.fileName}`} value={d.category} disabled={busy === d.id}
                      onChange={(e) => void setCategory(d.id, e.target.value)}>
                      {DOC_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                    </select>
                  ) : d.category}
                </td>
                <td className="op-num">{fileSize(d.sizeBytes)}</td>
                <td>{addedOn(d.createdAt)}</td>
                <td>{d.uploadedBy ?? <span className="op-na">Not available</span>}</td>
                <td>{d.scanned ? <Badge tone="occ">Details used</Badge> : <Badge tone="mute">Stored only</Badge>}</td>
                {canEdit && (
                  <td>
                    <button type="button" className="ca-btn ca-btn-ghost ca-btn-sm op-btn-danger" disabled={busy === d.id} onClick={() => void remove(d)}>Remove</button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

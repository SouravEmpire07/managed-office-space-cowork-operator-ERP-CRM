'use client';

import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { floorCode } from '@/lib/operator/domain/codes';
import { byId } from '@/lib/operator/domain/lookup';
import { STAGES, STAGE_LABEL } from '@/lib/operator/domain/stages';
import type { Agreement, Allocation, Billing, Snapshot, Stage } from '@/lib/operator/domain/types';
import { validateAgreement, type AgreementInput, type AllocationInput, type FieldErrors } from '@/lib/operator/domain/validate';
import { saveAgreement } from '@/lib/operator/repo/rpc';
import { routes } from '@/lib/operator/routes';
import { createBrowserClient } from '@/lib/operator/supabase/client';
import ModalForm from './ModalForm';
import { DeleteButton, num, str, text } from './shared';

/**
 * Add / edit an agreement and its seat allocations. Validates with the domain's
 * `validateAgreement` for instant inline errors, then calls `op_save_agreement`, which
 * re-checks everything (capacity too, against the data as it is NOW, not as this form
 * loaded). Success refreshes the page.
 */

type Row = { key: number; floorId: string; ws: string; start: string; end: string };
type Problems = Record<string, { message: string; fix?: string }>;

/** Every field key this form renders an error for. A key outside this list would be swallowed, so it goes to the form level. */
const FIELDS = [
  'client', 'stage', 'signed', 'start', 'end', 'ws', 'price', 'lockin', 'notice', 'deposit', 'escalation', 'brokerPct', 'alloc', 'override_reason',
] as const;

const NONNEG: [keyof AgreementInput, string][] = [
  ['pricePerWs', 'price'], ['deposit', 'deposit'], ['brokerPct', 'brokerPct'],
  ['escalationPct', 'escalation'], ['lockinMonths', 'lockin'], ['noticeMonths', 'notice'],
];

export function AgreementForm({ snapshot, editing, allocations, clientId, onClose }: {
  snapshot: Snapshot;
  editing?: Agreement;
  /** A new agreement opened from a client page starts with that client chosen. */
  clientId?: string;
  allocations?: Allocation[];
  onClose: () => void;
}) {
  const router = useRouter();
  const [f, setF] = useState(() => ({
    clientId: editing?.clientId ?? clientId ?? '', stage: (editing?.stage ?? 'prospect') as Stage, manager: editing?.manager ?? '',
    signedDate: editing?.signedDate ?? '', startDate: editing?.startDate ?? '', endDate: editing?.endDate ?? '',
    workstations: str(editing?.workstations), pricePerWs: str(editing?.pricePerWs),
    billing: (editing?.billing ?? '') as Billing | '', lockinMonths: str(editing?.lockinMonths),
    noticeMonths: str(editing?.noticeMonths), deposit: str(editing?.deposit), broker: editing?.broker ?? '',
    brokerPct: str(editing?.brokerPct), escalationPct: str(editing?.escalationPct),
  }));
  const [rows, setRows] = useState<Row[]>(() =>
    (allocations ?? []).map((a, i) => ({ key: i, floorId: a.floorId, ws: String(a.workstations), start: a.startDate, end: a.endDate ?? '' })));
  const [nextKey, setNextKey] = useState(rows.length);
  const [reason, setReason] = useState('');
  const [showReason, setShowReason] = useState(false);
  const [errors, setErrors] = useState<Problems>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);

  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((p) => ({ ...p, [k]: v }));

  const managers = useMemo(
    () => [...new Set(snapshot.agreements.map((a) => a.manager).filter((m): m is string => !!m))].sort(),
    [snapshot.agreements],
  );
  const floors = useMemo(
    () => snapshot.floors
      .map((fl) => ({ id: fl.id, code: floorCode(byId(snapshot.buildings, fl.buildingId), fl), leasable: fl.leasable }))
      .sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true })),
    [snapshot.floors, snapshot.buildings],
  );

  function build(): { input: AgreementInput; alloc: AllocationInput[] } {
    return {
      input: {
        clientId: f.clientId, stage: f.stage, manager: text(f.manager), signedDate: f.signedDate || null,
        startDate: f.startDate, endDate: f.endDate || null, workstations: num(f.workstations) as number,
        pricePerWs: num(f.pricePerWs), billing: f.billing || null, lockinMonths: num(f.lockinMonths),
        noticeMonths: num(f.noticeMonths), deposit: num(f.deposit), broker: text(f.broker),
        brokerPct: num(f.brokerPct), escalationPct: num(f.escalationPct),
      },
      alloc: rows.filter((r) => r.floorId || num(r.ws)).map((r) => ({ floorId: r.floorId, workstations: num(r.ws) as number, startDate: r.start, endDate: r.end || null })),
    };
  }

  function fail(next: Problems) {
    setErrors(next);
    if (next.override_reason) setShowReason(true);
    setAttempt((n) => n + 1);
  }

  async function submit() {
    setFormError(null);
    const { input, alloc } = build();
    const local: FieldErrors = validateAgreement(snapshot, input, alloc, reason, editing?.id ?? null);
    for (const [k, key] of NONNEG) {
      const v = input[k];
      if (typeof v === 'number' && v < 0) local[key] = 'Cannot be negative.';
    }
    if (Object.keys(local).length) {
      fail(Object.fromEntries(Object.entries(local).map(([k, m]) => [k, { message: m }])));
      return;
    }
    setBusy(true);
    try {
      const r = await saveAgreement(createBrowserClient(), { ...input, id: editing?.id }, alloc, reason);
      if ('problem' in r) {
        const p = r.problem;
        if (p.field === '_' || !(FIELDS as readonly string[]).includes(p.field)) {
          setErrors({});
          setFormError(`${p.message} ${p.fix}`.trim());
          setAttempt((n) => n + 1);
        } else {
          fail({ [p.field]: { message: p.message, fix: p.fix } });
        }
        return;
      }
      onClose();
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  const bad = (k: string) => (errors[k] ? { 'aria-invalid': true as const, 'aria-describedby': `ag-${k}-err` } : {});
  const Err = ({ k }: { k: string }) => errors[k]
    ? <span id={`ag-${k}-err`} className="op-field-err">{errors[k].message}{errors[k].fix ? ` ${errors[k].fix}` : ''}</span>
    : null;

  return (
    <ModalForm
      title={editing ? 'Edit agreement' : 'Add agreement'}
      submitLabel={editing ? 'Save changes' : 'Add agreement'}
      onClose={onClose} onSubmit={submit} busy={busy} attempt={attempt} formError={formError}
    >
      <div className="op-form-grid">
        <label className="op-field">Client
          <select className="op-input" value={f.clientId} onChange={(e) => set('clientId', e.target.value)} {...bad('client')}>
            <option value="">Select a client…</option>
            {snapshot.clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <Err k="client" />
        </label>
        <label className="op-field">Stage
          <select className="op-input" value={f.stage} onChange={(e) => set('stage', e.target.value as Stage)} {...bad('stage')}>
            {STAGES.map((s) => <option key={s} value={s}>{STAGE_LABEL[s]}</option>)}
          </select>
          <Err k="stage" />
        </label>
        <label className="op-field">Account / sales manager
          <input className="op-input" list="op-managers" value={f.manager} onChange={(e) => set('manager', e.target.value)} />
          <datalist id="op-managers">{managers.map((m) => <option key={m} value={m} />)}</datalist>
        </label>
        <label className="op-field">Signed date
          <input className="op-input" type="date" value={f.signedDate} onChange={(e) => set('signedDate', e.target.value)} {...bad('signed')} />
          <Err k="signed" />
        </label>
        <label className="op-field">Start date
          <input className="op-input" type="date" value={f.startDate} onChange={(e) => set('startDate', e.target.value)} {...bad('start')} />
          <Err k="start" />
        </label>
        <label className="op-field">End date
          <input className="op-input" type="date" value={f.endDate} onChange={(e) => set('endDate', e.target.value)} {...bad('end')} />
          <Err k="end" />
        </label>
        <label className="op-field">Workstations
          <input className="op-input" type="number" min={1} step={1} inputMode="numeric" value={f.workstations} onChange={(e) => set('workstations', e.target.value)} {...bad('ws')} />
          <Err k="ws" />
        </label>
        <label className="op-field">Price per workstation (₹)
          <input className="op-input" type="number" min={0} step="any" inputMode="decimal" value={f.pricePerWs} onChange={(e) => set('pricePerWs', e.target.value)} {...bad('price')} />
          <Err k="price" />
        </label>
        <label className="op-field">Billing
          <select className="op-input" value={f.billing} onChange={(e) => set('billing', e.target.value as Billing | '')}>
            <option value="">Not set</option>
            <option value="monthly">Monthly</option>
            <option value="quarterly">Quarterly</option>
          </select>
        </label>
        <label className="op-field">Lock-in (months)
          <input className="op-input" type="number" min={0} step={1} value={f.lockinMonths} onChange={(e) => set('lockinMonths', e.target.value)} {...bad('lockin')} />
          <Err k="lockin" />
        </label>
        <label className="op-field">Notice (months)
          <input className="op-input" type="number" min={0} step={1} value={f.noticeMonths} onChange={(e) => set('noticeMonths', e.target.value)} {...bad('notice')} />
          <Err k="notice" />
        </label>
        <label className="op-field">Security deposit (₹)
          <input className="op-input" type="number" min={0} step="any" value={f.deposit} onChange={(e) => set('deposit', e.target.value)} {...bad('deposit')} />
          <Err k="deposit" />
        </label>
        <label className="op-field">Annual escalation (%)
          <input className="op-input" type="number" min={0} step="any" value={f.escalationPct} onChange={(e) => set('escalationPct', e.target.value)} {...bad('escalation')} />
          <Err k="escalation" />
        </label>
        <label className="op-field">Broker
          <input className="op-input" value={f.broker} onChange={(e) => set('broker', e.target.value)} />
        </label>
        <label className="op-field">Brokerage (%)
          <input className="op-input" type="number" min={0} step="any" value={f.brokerPct} onChange={(e) => set('brokerPct', e.target.value)} {...bad('brokerPct')} />
          <Err k="brokerPct" />
        </label>
      </div>

      <fieldset className="op-alloc">
        <legend>Seats by floor</legend>
        {rows.length === 0 && <p className="op-note">No floors yet. Add one to place these seats.</p>}
        {rows.map((r, i) => {
          const upd = (patch: Partial<Row>) => setRows((p) => p.map((x) => (x.key === r.key ? { ...x, ...patch } : x)));
          return (
            <div key={r.key} className="op-alloc-row">
              <select className="op-input" aria-label={`Floor, row ${i + 1}`} value={r.floorId} onChange={(e) => upd({ floorId: e.target.value })} {...(i === 0 ? bad('alloc') : {})}>
                <option value="">Floor…</option>
                {floors.map((fl) => <option key={fl.id} value={fl.id}>{fl.code}{fl.leasable ? '' : ' (not leasable)'}</option>)}
              </select>
              <input className="op-input" type="number" min={1} step={1} aria-label={`Seats, row ${i + 1}`} placeholder="Seats" value={r.ws} onChange={(e) => upd({ ws: e.target.value })} />
              <input className="op-input" type="date" aria-label={`From, row ${i + 1}`} value={r.start} onChange={(e) => upd({ start: e.target.value })} />
              <input className="op-input" type="date" aria-label={`To, row ${i + 1}`} value={r.end} onChange={(e) => upd({ end: e.target.value })} />
              <button type="button" className="ca-btn ca-btn-ghost ca-btn-sm" onClick={() => setRows((p) => p.filter((x) => x.key !== r.key))}>Remove</button>
            </div>
          );
        })}
        <Err k="alloc" />
        <div>
          <button
            type="button" className="ca-btn ca-btn-ghost ca-btn-sm"
            onClick={() => { setRows((p) => [...p, { key: nextKey, floorId: '', ws: '', start: f.startDate, end: f.endDate }]); setNextKey((n) => n + 1); }}
          >Add floor</button>
        </div>
      </fieldset>

      {showReason && (
        <label className="op-field op-override">Reason for exceeding capacity
          <textarea className="op-input" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} {...bad('override_reason')} />
          <Err k="override_reason" />
          <span className="op-note">The reason is saved with the agreement.</span>
        </label>
      )}
    </ModalForm>
  );
}

/** Buttons for the Agreements page (add) and an Agreement page (edit, delete). Owners and staff only. */
export function AgreementActions({ snapshot, companyId, editing, allocations, clientId }: {
  snapshot: Snapshot;
  companyId: string;
  editing?: Agreement;
  clientId?: string;
  allocations?: Allocation[];
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={editing ? 'ca-btn ca-btn-ghost' : 'ca-btn'} onClick={() => setOpen(true)}>
        {editing ? 'Edit agreement' : 'Add agreement'}
      </button>
      {editing && (
        <DeleteButton
          table="op_agreements" id={editing.id} companyId={companyId} afterHref={routes.agreements()}
          confirmText="Delete this agreement? Its seat allocations and charges are deleted with it."
        />
      )}
      {open && <AgreementForm snapshot={snapshot} editing={editing} allocations={allocations} clientId={clientId} onClose={() => setOpen(false)} />}
    </>
  );
}

'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { type ReactNode, useState } from 'react';
import type { FieldErrors } from '@/lib/operator/domain/validate';
import { withFilters } from '@/lib/operator/nav';
import type { WriteResult } from '@/lib/operator/repo/write';
import { deleteRow } from '@/lib/operator/repo/write';
import { createBrowserClient } from '@/lib/operator/supabase/client';
import type { Table } from '@/lib/operator/services/table';
import type { OpTable } from '@/types/operator';
import DataTable from '../DataTable';
import { toast } from '../Toast';

/** Shared plumbing for the single-row forms (building, floor, client, landlord lease, cost, charge). */

export const num = (s: string): number | null => (s.trim() === '' ? null : Number(s));
export const text = (s: string): string | null => (s.trim() === '' ? null : s.trim());
export const str = (n: number | string | null | undefined) => (n == null ? '' : String(n));

type Problems = Record<string, { message: string; fix?: string }>;

/** Error state + submit flow of a modal form: local validation first, then the write. */
export function useSaveForm(prefix: string, onClose: () => void, fields: readonly string[]) {
  const router = useRouter();
  const [errors, setErrors] = useState<Problems>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);

  const fail = (next: Problems) => { setErrors(next); setAttempt((n) => n + 1); };
  const failForm = (message: string) => { setErrors({}); setFormError(message); setAttempt((n) => n + 1); };

  async function submit(local: FieldErrors, save: () => Promise<WriteResult>) {
    setFormError(null);
    if (Object.keys(local).length) {
      fail(Object.fromEntries(Object.entries(local).map(([k, m]) => [k, { message: m }])));
      return;
    }
    setBusy(true);
    try {
      const r = await save();
      if ('problem' in r) {
        const p = r.problem;
        // A key the form does not render would be swallowed: show it at form level instead.
        if (p.field === '_' || !fields.includes(p.field)) failForm(`${p.message} ${p.fix}`.trim());
        else fail({ [p.field]: { message: p.message, fix: p.fix } });
        return;
      }
      if ('toast' in r) { failForm(r.toast); return; }
      onClose();
      toast('Saved');
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  /** Editing a field clears its own error: a fixed value must not keep showing as wrong. */
  const clear = (k: string) => setErrors((e) => {
    if (!(k in e)) return e;
    const next = { ...e };
    delete next[k];
    return next;
  });

  return { errors, formError, busy, attempt, submit, prefix, clear };
}

type Form = ReturnType<typeof useSaveForm>;

/** A labelled input / select with its inline error. `k` is the validator's field key. */
export function Field({ form, k, label, value, onChange, type = 'text', int, list, children }: {
  form: Form;
  k: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  type?: 'text' | 'number' | 'date' | 'select';
  int?: boolean;
  list?: string;
  children?: ReactNode;
}) {
  const err = form.errors[k];
  const common = {
    className: 'op-input', value, onChange: (e: { target: { value: string } }) => { form.clear(k); onChange(e.target.value); },
    ...(err ? { 'aria-invalid': true as const, 'aria-describedby': `${form.prefix}-${k}-err` } : {}),
  };
  return (
    <label className="op-field">{label}
      {type === 'select'
        ? <select {...common}>{children}</select>
        : <input {...common} type={type} list={list} {...(type === 'number' ? { min: 0, step: int ? 1 : 'any', inputMode: int ? 'numeric' as const : 'decimal' as const } : {})} />}
      {err && <span id={`${form.prefix}-${k}-err`} className="op-field-err">{err.message}{err.fix ? ` ${err.fix}` : ''}</span>}
    </label>
  );
}

/**
 * Delete with a confirm. Filters by id AND company, treats a 0-row delete as an error,
 * and (when `afterHref` is given) navigates there keeping the current filters.
 *
 * A refused delete ("still has floors") describes the data at the moment of the attempt. A button
 * in a page header stays mounted while the blocker is removed elsewhere on the page, so pass the
 * page's `data` (the snapshot): the message shows only against the data it was raised on and goes
 * when a fresh one arrives. A button inside a modal unmounts with it and needs nothing.
 */
export function DeleteButton({ table, id, companyId, confirmText, afterHref, label = 'Delete', onDeleted, data }: {
  table: OpTable;
  id: string;
  companyId: string;
  confirmText: string;
  afterHref?: string;
  label?: string;
  /** Called after a successful delete (a modal closes itself). */
  onDeleted?: () => void;
  /** The page data a refusal is raised against; a fresh value drops the message. */
  data?: unknown;
}) {
  const router = useRouter();
  const search = useSearchParams().toString();
  const [refused, setRefused] = useState<{ text: string; on: unknown } | null>(null);
  const [busy, setBusy] = useState(false);
  const error = refused && refused.on === data ? refused.text : null;
  const setError = (text: string | null) => setRefused(text == null ? null : { text, on: data });

  async function remove() {
    if (!window.confirm(confirmText)) return;
    setError(null);
    setBusy(true);
    try {
      const r = await deleteRow(createBrowserClient(), table, id, companyId);
      if ('problem' in r) { setError(`${r.problem.message} ${r.problem.fix}`.trim()); return; }
      if ('toast' in r) { setError(r.toast); return; }
      if (afterHref) router.push(withFilters(afterHref, search));
      toast('Deleted');
      onDeleted?.();
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button type="button" className="ca-btn ca-btn-ghost op-btn-danger" disabled={busy} onClick={remove}>{label}</button>
      {error && <span role="alert" className="op-note">{error}</span>}
    </>
  );
}

/**
 * A table whose rows an owner can click to edit, with an Add button beside the export
 * buttons. The table is the same view-model members see; `renderForm(null)` = add.
 */
export function EditableTable({ table, filterLine, asOf, companyId, empty, note, addLabel, canEdit, renderForm }: {
  table: Table;
  filterLine: string;
  asOf: string;
  companyId: string;
  empty?: string;
  note?: ReactNode;
  /** Omit to leave the Add button out (e.g. when the page header already has one). */
  addLabel?: string;
  canEdit: boolean;
  renderForm: (editingId: string | null, onClose: () => void) => ReactNode;
}) {
  const [open, setOpen] = useState<string | 'new' | null>(null);
  const close = () => setOpen(null);
  return (
    <>
      <DataTable
        table={table} filterLine={filterLine} asOf={asOf} companyId={companyId} empty={empty} heading={null} note={note}
        onRow={canEdit ? setOpen : undefined}
        extra={canEdit && addLabel ? <button type="button" className="ca-btn ca-btn-sm" onClick={() => setOpen('new')}>{addLabel}</button> : undefined}
      />
      {open !== null && renderForm(open === 'new' ? null : open, close)}
    </>
  );
}

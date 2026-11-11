'use client';

import { useMemo, useState } from 'react';
import { floorCode } from '@/lib/operator/domain/codes';
import { byId } from '@/lib/operator/domain/lookup';
import type { ClientCharge, Floor, Snapshot } from '@/lib/operator/domain/types';
import { validateCharge } from '@/lib/operator/domain/validate';
import { insertRow, updateRow } from '@/lib/operator/repo/write';
import { date, money, type Table, text as cellText } from '@/lib/operator/services/table';
import { createBrowserClient } from '@/lib/operator/supabase/client';
import ModalForm from './ModalForm';
import { DeleteButton, EditableTable, Field, num, str, text, useSaveForm } from './shared';

const codeOf = (s: Snapshot, f: Floor) => floorCode(byId(s.buildings, f.buildingId), f);

/** An extra charge billed to a client on one floor of an agreement (parking, common area, and so on). */
export function ChargeForm({ snapshot, companyId, agreementId, editing, onClose }: {
  snapshot: Snapshot;
  companyId: string;
  agreementId: string;
  editing?: ClientCharge;
  onClose: () => void;
}) {
  const [f, setF] = useState({
    floorId: editing?.floorId ?? '', category: editing?.category ?? '', description: editing?.description ?? '',
    amount: str(editing?.amount), startDate: editing?.startDate ?? '', endDate: editing?.endDate ?? '',
  });
  const form = useSaveForm('chg', onClose, ['floor','category','description','amount','start','end']);
  const set = <K extends keyof typeof f>(k: K) => (v: string) => setF((p) => ({ ...p, [k]: v }));
  const categories = useMemo(() => [...new Set(snapshot.charges.map((c) => c.category))].sort(), [snapshot.charges]);
  const floors = useMemo(() => {
    const own = new Set(snapshot.allocations.filter((a) => a.agreementId === agreementId).map((a) => a.floorId));
    return snapshot.floors
      .filter((x) => own.size === 0 || own.has(x.id) || x.id === editing?.floorId)
      .map((x) => ({ id: x.id, code: codeOf(snapshot, x) }))
      .sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true }));
  }, [snapshot, agreementId, editing?.floorId]);

  function submit() {
    const input: Partial<ClientCharge> = {
      agreementId, floorId: f.floorId, category: f.category.trim(), description: text(f.description), amount: num(f.amount),
      startDate: f.startDate, endDate: f.endDate || null,
    };
    const row = {
      agreement_id: agreementId, floor_id: input.floorId, category: input.category, description: input.description,
      amount: input.amount, start_date: input.startDate, end_date: input.endDate,
    };
    void form.submit(validateCharge(input), () => {
      const db = createBrowserClient();
      return editing
        ? updateRow(db, 'op_client_charges', editing.id, row, companyId)
        : insertRow(db, 'op_client_charges', { ...row, company_id: companyId });
    });
  }

  return (
    <ModalForm
      title={editing ? 'Edit charge' : 'Add charge'} submitLabel="Save"
      onClose={onClose} onSubmit={submit} busy={form.busy} attempt={form.attempt} formError={form.formError}
      danger={editing && (
        <DeleteButton table="op_client_charges" id={editing.id} companyId={companyId} onDeleted={onClose} confirmText="Delete this charge?" />
      )}
    >
      <div className="op-form-grid">
        <Field form={form} k="floor" label="Floor" type="select" value={f.floorId} onChange={set('floorId')}>
          <option value="">Select a floor…</option>
          {floors.map((x) => <option key={x.id} value={x.id}>{x.code}</option>)}
        </Field>
        <Field form={form} k="category" label="Category" list="op-charge-cats" value={f.category} onChange={set('category')} />
        <datalist id="op-charge-cats">{categories.map((c) => <option key={c} value={c} />)}</datalist>
        <Field form={form} k="description" label="Description" value={f.description} onChange={set('description')} />
        <Field form={form} k="amount" label="Amount (₹ per month)" type="number" value={f.amount} onChange={set('amount')} />
        <Field form={form} k="start" label="Start date" type="date" value={f.startDate} onChange={set('startDate')} />
        <Field form={form} k="end" label="End date" type="date" value={f.endDate} onChange={set('endDate')} />
      </div>
    </ModalForm>
  );
}

/** Charges of one agreement: a table; an owner clicks a row to edit. */
export function ChargeManager({ snapshot, companyId, agreementId, canEdit, filterLine, asOf }: {
  snapshot: Snapshot; companyId: string; agreementId: string; canEdit: boolean; filterLine: string; asOf: string;
}) {
  const table = useMemo<Table>(() => {
    const rows = snapshot.charges.filter((x) => x.agreementId === agreementId);
    return {
      id: `charges-${agreementId}`,
      title: 'Charges',
      headers: [{ label: 'Category' }, { label: 'Description' }, { label: 'Floor' }, { label: 'Start' }, { label: 'End' }, { label: 'Amount / month', numeric: true }],
      rows: rows.map((x) => {
        const fl = byId(snapshot.floors, x.floorId);
        return {
          id: x.id,
          cells: [cellText(x.category), cellText(x.description), cellText(fl ? codeOf(snapshot, fl) : null), date(x.startDate), x.endDate ? date(x.endDate) : cellText('Ongoing'), money(x.amount)],
        };
      }),
      foot: null,
    };
  }, [snapshot, agreementId]);
  return (
    <EditableTable
      table={table} filterLine={filterLine} asOf={asOf} companyId={companyId} canEdit={canEdit} addLabel="Add charge"
      note="Extra monthly charges billed to this client, such as parking or common area charges." empty="No charges yet."
      renderForm={(id, close) => (
        <ChargeForm snapshot={snapshot} companyId={companyId} agreementId={agreementId} editing={id ? byId(snapshot.charges, id) : undefined} onClose={close} />
      )}
    />
  );
}

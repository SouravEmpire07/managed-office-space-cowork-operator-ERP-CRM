'use client';

import { useMemo, useState } from 'react';
import { byId } from '@/lib/operator/domain/lookup';
import type { OperatingCost, Snapshot } from '@/lib/operator/domain/types';
import { validateCost } from '@/lib/operator/domain/validate';
import { insertRow, updateRow } from '@/lib/operator/repo/write';
import type { Table } from '@/lib/operator/services/table';
import { createBrowserClient } from '@/lib/operator/supabase/client';
import ModalForm from './ModalForm';
import { DeleteButton, EditableTable, Field, num, str, text, useSaveForm } from './shared';

export function CostForm({ snapshot, companyId, buildingId, editing, onClose }: {
  snapshot: Snapshot;
  companyId: string;
  buildingId: string;
  editing?: OperatingCost;
  onClose: () => void;
}) {
  const [f, setF] = useState({
    category: editing?.category ?? '', description: editing?.description ?? '', amount: str(editing?.amount),
    startDate: editing?.startDate ?? '', endDate: editing?.endDate ?? '',
  });
  const form = useSaveForm('cst', onClose, ['category','description','amount','start','end']);
  const set = <K extends keyof typeof f>(k: K) => (v: string) => setF((p) => ({ ...p, [k]: v }));
  const categories = useMemo(() => [...new Set(snapshot.costs.map((c) => c.category))].sort(), [snapshot.costs]);

  function submit() {
    const input: Partial<OperatingCost> = {
      buildingId, category: f.category.trim(), description: text(f.description), amount: num(f.amount),
      startDate: f.startDate, endDate: f.endDate || null,
    };
    const row = {
      building_id: buildingId, category: input.category, description: input.description, amount: input.amount,
      start_date: input.startDate, end_date: input.endDate,
    };
    void form.submit(validateCost(input), () => {
      const db = createBrowserClient();
      return editing
        ? updateRow(db, 'op_operating_costs', editing.id, row, companyId)
        : insertRow(db, 'op_operating_costs', { ...row, company_id: companyId });
    });
  }

  return (
    <ModalForm
      title={editing ? 'Edit operating cost' : 'Add operating cost'} submitLabel="Save"
      onClose={onClose} onSubmit={submit} busy={form.busy} attempt={form.attempt} formError={form.formError}
      danger={editing && (
        <DeleteButton table="op_operating_costs" id={editing.id} companyId={companyId} onDeleted={onClose} confirmText="Delete this operating cost?" />
      )}
    >
      <div className="op-form-grid">
        <Field form={form} k="category" label="Category" list="op-cost-cats" value={f.category} onChange={set('category')} />
        <datalist id="op-cost-cats">{categories.map((c) => <option key={c} value={c} />)}</datalist>
        <Field form={form} k="description" label="Description" value={f.description} onChange={set('description')} />
        <Field form={form} k="amount" label="Amount (₹ per month)" type="number" value={f.amount} onChange={set('amount')} />
        <Field form={form} k="start" label="Start date" type="date" value={f.startDate} onChange={set('startDate')} />
        <Field form={form} k="end" label="End date" type="date" value={f.endDate} onChange={set('endDate')} />
      </div>
    </ModalForm>
  );
}

/** The Operating costs tab: the costs table; an owner clicks a row to edit. */
export function CostManager({ snapshot, companyId, buildingId, table, filterLine, asOf, canEdit }: {
  snapshot: Snapshot; companyId: string; buildingId: string; table: Table; filterLine: string; asOf: string; canEdit: boolean;
}) {
  return (
    <EditableTable
      table={table} filterLine={filterLine} asOf={asOf} companyId={companyId} canEdit={canEdit} addLabel="Add cost"
      note="Recurring monthly costs of running this building." empty="No operating costs recorded."
      renderForm={(id, close) => (
        <CostForm snapshot={snapshot} companyId={companyId} buildingId={buildingId} editing={id ? byId(snapshot.costs, id) : undefined} onClose={close} />
      )}
    />
  );
}

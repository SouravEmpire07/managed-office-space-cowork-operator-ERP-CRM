'use client';

import { useState } from 'react';
import { byId } from '@/lib/operator/domain/lookup';
import type { Lease, Snapshot } from '@/lib/operator/domain/types';
import { validateLease } from '@/lib/operator/domain/validate';
import { insertRow, updateRow } from '@/lib/operator/repo/write';
import type { Table } from '@/lib/operator/services/table';
import { createBrowserClient } from '@/lib/operator/supabase/client';
import ModalForm from './ModalForm';
import { DeleteButton, EditableTable, Field, num, str, useSaveForm } from './shared';

/** Landlord lease: what the operator pays the landlord for a building. */
export function LeaseForm({ companyId, buildingId, editing, onClose }: {
  companyId: string;
  buildingId: string;
  editing?: Lease;
  onClose: () => void;
}) {
  const [f, setF] = useState({
    landlord: editing?.landlord ?? '', startDate: editing?.startDate ?? '', endDate: editing?.endDate ?? '',
    lockinMonths: str(editing?.lockinMonths), noticeMonths: str(editing?.noticeMonths), rent: str(editing?.rent),
    cam: str(editing?.cam), escalationPct: str(editing?.escalationPct),
  });
  const form = useSaveForm('lse', onClose, ['landlord','start','end','lockin','notice','rent','cam','escalation']);
  const set = <K extends keyof typeof f>(k: K) => (v: string) => setF((p) => ({ ...p, [k]: v }));

  function submit() {
    const input: Partial<Lease> = {
      buildingId, landlord: f.landlord.trim(), startDate: f.startDate, endDate: f.endDate || null,
      lockinMonths: num(f.lockinMonths), noticeMonths: num(f.noticeMonths), rent: num(f.rent), cam: num(f.cam),
      escalationPct: num(f.escalationPct),
    };
    const row = {
      building_id: buildingId, landlord: input.landlord, start_date: input.startDate, end_date: input.endDate,
      lockin_months: input.lockinMonths, notice_months: input.noticeMonths, rent: input.rent, cam: input.cam,
      escalation_pct: input.escalationPct,
    };
    void form.submit(validateLease(input), () => {
      const db = createBrowserClient();
      return editing
        ? updateRow(db, 'op_leases', editing.id, row, companyId)
        : insertRow(db, 'op_leases', { ...row, company_id: companyId });
    });
  }

  return (
    <ModalForm
      title={editing ? 'Edit landlord lease' : 'Add landlord lease'} submitLabel="Save"
      onClose={onClose} onSubmit={submit} busy={form.busy} attempt={form.attempt} formError={form.formError}
      danger={editing && (
        <DeleteButton table="op_leases" id={editing.id} companyId={companyId} onDeleted={onClose}
          confirmText="Delete this landlord lease? Landlord cost will show as not available." />
      )}
    >
      <div className="op-form-grid">
        <Field form={form} k="landlord" label="Landlord" value={f.landlord} onChange={set('landlord')} />
        <Field form={form} k="start" label="Lease start date" type="date" value={f.startDate} onChange={set('startDate')} />
        <Field form={form} k="end" label="Lease end date" type="date" value={f.endDate} onChange={set('endDate')} />
        <Field form={form} k="lockin" label="Lock-in period (months)" type="number" int value={f.lockinMonths} onChange={set('lockinMonths')} />
        <Field form={form} k="notice" label="Notice period (months)" type="number" int value={f.noticeMonths} onChange={set('noticeMonths')} />
        <Field form={form} k="rent" label="Rent (₹ per month)" type="number" value={f.rent} onChange={set('rent')} />
        <Field form={form} k="cam" label="CAM – common area maintenance (₹ per month)" type="number" value={f.cam} onChange={set('cam')} />
        <Field form={form} k="escalation" label="Annual escalation (%)" type="number" value={f.escalationPct} onChange={set('escalationPct')} />
      </div>
    </ModalForm>
  );
}

/** The Landlord lease tab: the leases table; an owner clicks a row to edit. */
export function LeaseManager({ snapshot, companyId, buildingId, table, filterLine, asOf, canEdit }: {
  snapshot: Snapshot; companyId: string; buildingId: string; table: Table; filterLine: string; asOf: string; canEdit: boolean;
}) {
  return (
    <EditableTable
      table={table} filterLine={filterLine} asOf={asOf} companyId={companyId} canEdit={canEdit} addLabel="Add lease"
      note={'Landlord cost comes only from these records, never from client revenue. Empty amounts stay "not available".'}
      empty="No landlord lease recorded. Landlord cost and contribution will show as not available."
      renderForm={(id, close) => (
        <LeaseForm companyId={companyId} buildingId={buildingId} editing={id ? byId(snapshot.leases, id) : undefined} onClose={close} />
      )}
    />
  );
}

'use client';

import { useState } from 'react';
import type { Client, Snapshot } from '@/lib/operator/domain/types';
import { validateClient } from '@/lib/operator/domain/validate';
import { insertRow, updateRow } from '@/lib/operator/repo/write';
import { routes } from '@/lib/operator/routes';
import { createBrowserClient } from '@/lib/operator/supabase/client';
import ModalForm from './ModalForm';
import { DeleteButton, Field, text, useSaveForm } from './shared';

/** Add / edit a client (the `op_clients` table; "client" on screen). */
export function ClientForm({ snapshot, companyId, editing, onClose }: {
  snapshot: Snapshot;
  companyId: string;
  editing?: Client;
  onClose: () => void;
}) {
  const [f, setF] = useState({ name: editing?.name ?? '', alias: editing?.alias ?? '', industry: editing?.industry ?? '' });
  const form = useSaveForm('occ', onClose, ['name','alias','industry']);
  const set = <K extends keyof typeof f>(k: K) => (v: string) => setF((p) => ({ ...p, [k]: v }));

  function submit() {
    const input: Partial<Client> = { name: f.name.trim(), alias: f.alias.trim().toUpperCase(), industry: text(f.industry) };
    const row = { name: input.name, alias: input.alias, industry: input.industry };
    void form.submit(validateClient(snapshot, input, editing?.id ?? null), () => {
      const db = createBrowserClient();
      return editing
        ? updateRow(db, 'op_clients', editing.id, row, companyId)
        : insertRow(db, 'op_clients', { ...row, company_id: companyId });
    });
  }

  return (
    <ModalForm
      title={editing ? 'Edit client' : 'Add client'} submitLabel="Save"
      onClose={onClose} onSubmit={submit} busy={form.busy} attempt={form.attempt} formError={form.formError}
    >
      <div className="op-form-grid">
        <Field form={form} k="name" label="Name" value={f.name} onChange={set('name')} />
        <Field form={form} k="alias" label="Client code (2–6 letters or digits)" value={f.alias} onChange={set('alias')} />
        <Field form={form} k="industry" label="Industry" value={f.industry} onChange={set('industry')} />
      </div>
    </ModalForm>
  );
}

/** Add on the Clients page; Edit and Delete on a Client page. */
export function ClientActions({ snapshot, companyId, editing }: { snapshot: Snapshot; companyId: string; editing?: Client }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={editing ? 'ca-btn ca-btn-ghost' : 'ca-btn'} onClick={() => setOpen(true)}>
        {editing ? 'Edit client' : 'Add client'}
      </button>
      {editing && (
        <DeleteButton
          table="op_clients" id={editing.id} companyId={companyId} afterHref={routes.clients()} data={snapshot}
          confirmText="Delete this client? A client with agreements cannot be deleted."
        />
      )}
      {open && <ClientForm snapshot={snapshot} companyId={companyId} editing={editing} onClose={() => setOpen(false)} />}
    </>
  );
}

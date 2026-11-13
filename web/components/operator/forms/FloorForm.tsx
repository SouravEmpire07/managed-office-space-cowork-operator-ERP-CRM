'use client';

import { useState } from 'react';
import type { FloorStats } from '@/lib/operator/domain/capacity';
import { byId } from '@/lib/operator/domain/lookup';
import type { Floor, Snapshot } from '@/lib/operator/domain/types';
import { validateFloor } from '@/lib/operator/domain/validate';
import { insertRow, updateRow } from '@/lib/operator/repo/write';
import type { Table } from '@/lib/operator/services/table';
import { createBrowserClient } from '@/lib/operator/supabase/client';
import { FloorStack } from '../Occupancy';
import ModalForm from './ModalForm';
import { DeleteButton, EditableTable, Field, num, str, useSaveForm } from './shared';

const FLOOR_TYPES = ['Office', 'Coworking', 'Managed office', 'Amenity', 'Parking', 'Retail', 'Other'] as const;

export function FloorForm({ snapshot, companyId, buildingId, asOf, editing, onClose }: {
  snapshot: Snapshot;
  companyId: string;
  buildingId: string;
  asOf: string;
  editing?: Floor;
  onClose: () => void;
}) {
  const [f, setF] = useState(() => ({
    label: editing?.label ?? '', level: str(editing?.level), type: editing?.type ?? '', leasable: editing?.leasable ?? true,
    totalSeats: str(editing?.totalSeats), rentableSeats: str(editing?.rentableSeats), targetSeats: str(editing?.targetSeats),
    chargeableArea: str(editing?.chargeableArea), carpetArea: str(editing?.carpetArea),
  }));
  const form = useSaveForm('flr', onClose, ['label','level','type','total','rentable','target','chargeable','carpet']);
  const set = <K extends keyof typeof f>(k: K) => (v: string) => setF((p) => ({ ...p, [k]: v }));

  function submit() {
    const input: Partial<Floor> = {
      buildingId, label: f.label.trim().toUpperCase(), level: num(f.level), type: f.type || null, leasable: f.leasable,
      totalSeats: num(f.totalSeats), rentableSeats: num(f.rentableSeats), targetSeats: num(f.targetSeats),
      chargeableArea: num(f.chargeableArea), carpetArea: num(f.carpetArea),
    };
    const row = {
      building_id: buildingId, label: input.label, level: input.level, type: input.type, leasable: input.leasable,
      total_seats: input.totalSeats, rentable_seats: input.rentableSeats, target_seats: input.targetSeats,
      chargeable_area: input.chargeableArea, carpet_area: input.carpetArea,
    };
    void form.submit(validateFloor(snapshot, input, editing?.id ?? null, asOf), () => {
      const db = createBrowserClient();
      return editing
        ? updateRow(db, 'op_floors', editing.id, row, companyId)
        : insertRow(db, 'op_floors', { ...row, company_id: companyId });
    });
  }

  return (
    <ModalForm
      title={editing ? 'Edit floor' : 'Add floor'} submitLabel="Save"
      onClose={onClose} onSubmit={submit} busy={form.busy} attempt={form.attempt} formError={form.formError}
      danger={editing && (
        <DeleteButton table="op_floors" id={editing.id} companyId={companyId} onDeleted={onClose}
          confirmText="Delete this floor? A floor with seats allocated cannot be deleted." />
      )}
    >
      <div className="op-form-grid">
        <Field form={form} k="label" label="Floor (number, G or B)" value={f.label} onChange={set('label')} />
        <Field form={form} k="level" label="Level (ground is 0)" type="number" int value={f.level} onChange={set('level')} />
        <Field form={form} k="type" label="Type" type="select" value={f.type} onChange={set('type')}>
          <option value="">Select a type…</option>
          {FLOOR_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
        </Field>
        <label className="op-field op-check">
          <input type="checkbox" checked={f.leasable} onChange={(e) => setF((p) => ({ ...p, leasable: e.target.checked }))} />
          Leasable
        </label>
        <Field form={form} k="total" label="Total seats (capacity)" type="number" int value={f.totalSeats} onChange={set('totalSeats')} />
        <Field form={form} k="rentable" label="Billable seats" type="number" int value={f.rentableSeats} onChange={set('rentableSeats')} />
        <Field form={form} k="target" label="Target seats (budget)" type="number" int value={f.targetSeats} onChange={set('targetSeats')} />
        <Field form={form} k="chargeable" label="Chargeable area (SBA, sq ft)" type="number" value={f.chargeableArea} onChange={set('chargeableArea')} />
        <Field form={form} k="carpet" label="Carpet area (sq ft)" type="number" value={f.carpetArea} onChange={set('carpetArea')} />
      </div>
    </ModalForm>
  );
}

type TableProps = { table: Table; filterLine: string; asOf: string; canEdit: boolean };

/** The Floors tab: the floors table; an owner clicks a row to edit that floor. */
export function FloorManager({ snapshot, companyId, buildingId, table, filterLine, asOf, canEdit }: { snapshot: Snapshot; companyId: string; buildingId: string } & TableProps) {
  return (
    <EditableTable
      table={table} filterLine={filterLine} asOf={asOf} companyId={companyId} canEdit={canEdit} empty="No floors yet."
      note={canEdit ? 'Floor codes are generated from the building code and label. Click a row to edit.' : 'Floor codes are generated from the building code and label.'}
      renderForm={(id, close) => (
        <FloorForm snapshot={snapshot} companyId={companyId} buildingId={buildingId} asOf={asOf} editing={id ? byId(snapshot.floors, id) : undefined} onClose={close} />
      )}
    />
  );
}

/** "Add floor" in the building page header. */
export function AddFloorButton({ snapshot, companyId, buildingId, asOf }: { snapshot: Snapshot; companyId: string; buildingId: string; asOf: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="ca-btn" onClick={() => setOpen(true)}>Add floor</button>
      {open && <FloorForm snapshot={snapshot} companyId={companyId} buildingId={buildingId} asOf={asOf} onClose={() => setOpen(false)} />}
    </>
  );
}

/** The floor stack where an owner clicks a slab to edit that floor. */
export function FloorStackEdit({ snapshot, companyId, buildingId, asOf, floors }: {
  snapshot: Snapshot; companyId: string; buildingId: string; asOf: string;
  floors: { floor: Floor; code: string; stats: FloorStats }[];
}) {
  const [editing, setEditing] = useState<Floor | null>(null);
  return (
    <>
      <FloorStack
        floors={floors}
        slabAction={(floor, slab) => (
          <button type="button" className="op-slab-btn" aria-label={`Edit floor ${floor.label}`} title={`${floor.type ?? 'Floor'} · click to edit`} onClick={() => setEditing(floor)}>
            {slab}
          </button>
        )}
      />
      {editing && <FloorForm snapshot={snapshot} companyId={companyId} buildingId={buildingId} asOf={asOf} editing={editing} onClose={() => setEditing(null)} />}
    </>
  );
}

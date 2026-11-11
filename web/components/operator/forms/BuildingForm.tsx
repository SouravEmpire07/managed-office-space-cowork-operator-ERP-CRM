'use client';

import { useState } from 'react';
import type { Building, Snapshot } from '@/lib/operator/domain/types';
import { validateBuilding } from '@/lib/operator/domain/validate';
import { insertRow, updateRow } from '@/lib/operator/repo/write';
import { routes } from '@/lib/operator/routes';
import { createBrowserClient } from '@/lib/operator/supabase/client';
import ModalForm from './ModalForm';
import { DeleteButton, Field, num, str, text, useSaveForm } from './shared';

/** Add / edit a building. */
export function BuildingForm({ snapshot, companyId, editing, onClose }: {
  snapshot: Snapshot;
  companyId: string;
  editing?: Building;
  onClose: () => void;
}) {
  const [f, setF] = useState(() => ({
    code: editing?.code ?? '', name: editing?.name ?? '', city: editing?.city ?? '', region: editing?.region ?? '',
    microMarket: editing?.microMarket ?? '', address: editing?.address ?? '', handoverRent: str(editing?.handoverRent),
    currentRent: str(editing?.currentRent), lockinEnd: editing?.lockinEnd ?? '', lockinStatus: editing?.lockinStatus ?? '',
    totalArea: str(editing?.totalArea), totalSeats: str(editing?.totalSeats), avgPrice: str(editing?.avgPrice),
    targetPrice: str(editing?.targetPrice), currentRevenue: str(editing?.currentRevenue), parkingSlots: str(editing?.parkingSlots),
    parkingCost: str(editing?.parkingCost), parkingRevenue: str(editing?.parkingRevenue),
  }));
  const form = useSaveForm('bld', onClose, ['code','name','city','region','microMarket','address','handoverRent','currentRent','lockinEnd','lockinStatus','totalArea','totalSeats','avgPrice','targetPrice','currentRevenue','parkingSlots','parkingCost','parkingRevenue']);
  const set = <K extends keyof typeof f>(k: K) => (v: string) => setF((p) => ({ ...p, [k]: v }));

  function submit() {
    const input: Partial<Building> = {
      code: f.code.trim().toUpperCase(), name: f.name.trim(), city: f.city.trim(), region: text(f.region), microMarket: text(f.microMarket),
      address: text(f.address), handoverRent: num(f.handoverRent), currentRent: num(f.currentRent), lockinEnd: f.lockinEnd || null,
      lockinStatus: f.lockinStatus || null, totalArea: num(f.totalArea), totalSeats: num(f.totalSeats), avgPrice: num(f.avgPrice),
      targetPrice: num(f.targetPrice), currentRevenue: num(f.currentRevenue), parkingSlots: num(f.parkingSlots),
      parkingCost: num(f.parkingCost), parkingRevenue: num(f.parkingRevenue),
    };
    const row = {
      code: input.code, name: input.name, city: input.city, region: input.region, micro_market: input.microMarket,
      address: input.address, handover_rent: input.handoverRent, current_rent: input.currentRent, lockin_end: input.lockinEnd,
      lockin_status: input.lockinStatus, total_area: input.totalArea, total_seats: input.totalSeats, avg_price: input.avgPrice,
      target_price: input.targetPrice, current_revenue: input.currentRevenue, parking_slots: input.parkingSlots,
      parking_cost: input.parkingCost, parking_revenue: input.parkingRevenue,
    };
    void form.submit(validateBuilding(snapshot, input, editing?.id ?? null), () => {
      const db = createBrowserClient();
      return editing
        ? updateRow(db, 'op_buildings', editing.id, row, companyId)
        : insertRow(db, 'op_buildings', { ...row, company_id: companyId });
    });
  }

  return (
    <ModalForm
      title={editing ? 'Edit building' : 'Add building'} submitLabel="Save"
      onClose={onClose} onSubmit={submit} busy={form.busy} attempt={form.attempt} formError={form.formError}
    >
      <div className="op-form-grid">
        <Field form={form} k="code" label="Code" value={f.code} onChange={set('code')} />
        <Field form={form} k="name" label="Name" value={f.name} onChange={set('name')} />
        <Field form={form} k="city" label="City" value={f.city} onChange={set('city')} />
        <Field form={form} k="region" label="Region" value={f.region} onChange={set('region')} />
        <Field form={form} k="microMarket" label="Micro-market" value={f.microMarket} onChange={set('microMarket')} />
        <Field form={form} k="address" label="Address" value={f.address} onChange={set('address')} />
        <Field form={form} k="handoverRent" label="Rent at handover (₹ per month)" type="number" value={f.handoverRent} onChange={set('handoverRent')} />
        <Field form={form} k="currentRent" label="Current rent (₹ per month)" type="number" value={f.currentRent} onChange={set('currentRent')} />
        <Field form={form} k="lockinEnd" label="Lock-in ends" type="date" value={f.lockinEnd} onChange={set('lockinEnd')} />
        <Field form={form} k="lockinStatus" label="Lock-in status" type="select" value={f.lockinStatus} onChange={set('lockinStatus')}>
          <option value="">Not set</option>
          <option value="In lock-in">In lock-in</option>
          <option value="Out of lock-in">Out of lock-in</option>
        </Field>
        <Field form={form} k="totalArea" label="Leasable area (sq ft)" type="number" value={f.totalArea} onChange={set('totalArea')} />
        <Field form={form} k="totalSeats" label="Total seats" type="number" int value={f.totalSeats} onChange={set('totalSeats')} />
        <Field form={form} k="avgPrice" label="Average price per seat (₹)" type="number" value={f.avgPrice} onChange={set('avgPrice')} />
        <Field form={form} k="targetPrice" label="Target price per seat (₹)" type="number" value={f.targetPrice} onChange={set('targetPrice')} />
        <Field form={form} k="currentRevenue" label="Current revenue (₹ per month)" type="number" value={f.currentRevenue} onChange={set('currentRevenue')} />
        <Field form={form} k="parkingSlots" label="Parking slots" type="number" int value={f.parkingSlots} onChange={set('parkingSlots')} />
        <Field form={form} k="parkingCost" label="Parking cost to landlord (₹)" type="number" value={f.parkingCost} onChange={set('parkingCost')} />
        <Field form={form} k="parkingRevenue" label="Parking revenue (₹)" type="number" value={f.parkingRevenue} onChange={set('parkingRevenue')} />
      </div>
    </ModalForm>
  );
}

/** Add on the Buildings page; Edit and Delete on a Building page. The page shows these to owners and staff only. */
export function BuildingActions({ snapshot, companyId, editing }: { snapshot: Snapshot; companyId: string; editing?: Building }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={editing ? 'ca-btn ca-btn-ghost' : 'ca-btn'} onClick={() => setOpen(true)}>
        {editing ? 'Edit building' : 'Add building'}
      </button>
      {editing && (
        <DeleteButton
          table="op_buildings" id={editing.id} companyId={companyId} afterHref={routes.buildings()}
          confirmText="Delete this building? A building that still has floors, a landlord lease, operating costs or documents cannot be deleted."
        />
      )}
      {open && <BuildingForm snapshot={snapshot} companyId={companyId} editing={editing} onClose={() => setOpen(false)} />}
    </>
  );
}

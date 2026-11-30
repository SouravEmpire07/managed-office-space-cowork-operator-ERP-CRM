'use client';

import { useState } from 'react';
import type { Building, Snapshot } from '@/lib/operator/domain/types';
import { buildingStats } from '@/lib/operator/domain/capacity';
import { fdate, todayInKolkata } from '@/lib/operator/domain/dates';
import { buildingLockin, rentInForce } from '@/lib/operator/domain/finance';
import { count, inr } from '@/lib/operator/domain/format';
import { validateBuilding } from '@/lib/operator/domain/validate';
import { insertRow, updateRow } from '@/lib/operator/repo/write';
import { routes } from '@/lib/operator/routes';
import { createBrowserClient } from '@/lib/operator/supabase/client';
import ModalForm from './ModalForm';
import { DeleteButton, Field, num, str, text, useSaveForm } from './shared';

/**
 * Add / edit a building. Only what belongs to the BUILDING is typed here. Rent, lease start and
 * lock-in come from the landlord lease (Landlord lease tab); billable seats are the sum of the
 * floors (Floors tab). They are shown read-only so there is exactly one place to change each —
 * typed copies used to disagree with the lease and floors and skewed the P&L and targets.
 */
export function BuildingForm({ snapshot, companyId, editing, onClose }: {
  snapshot: Snapshot;
  companyId: string;
  editing?: Building;
  onClose: () => void;
}) {
  const [f, setF] = useState(() => ({
    code: editing?.code ?? '', name: editing?.name ?? '', city: editing?.city ?? '',
    microMarket: editing?.microMarket ?? '', address: editing?.address ?? '',
    totalArea: str(editing?.totalArea), targetPrice: str(editing?.targetPrice),
    parkingSlots: str(editing?.parkingSlots), parkingCost: str(editing?.parkingCost), parkingRevenue: str(editing?.parkingRevenue),
  }));
  const form = useSaveForm('bld', onClose, ['code','name','city','microMarket','address','totalArea','targetPrice','parkingSlots','parkingCost','parkingRevenue']);
  const set = <K extends keyof typeof f>(k: K) => (v: string) => setF((p) => ({ ...p, [k]: v }));

  const today = todayInKolkata();
  const lock = editing ? buildingLockin(snapshot, editing, today) : null;
  const lease = lock?.lease ?? null;
  const inForce = editing ? rentInForce(snapshot, editing, today) : { leases: [], rent: null };
  const many = inForce.leases.length > 1;
  const billable = editing ? buildingStats(snapshot, editing, today).rent : 0;
  const price = num(f.targetPrice);
  const target = billable && price != null && Number.isFinite(billable * price) ? billable * price : null;

  function submit() {
    const input: Partial<Building> = {
      code: f.code.trim().toUpperCase(), name: f.name.trim(), city: f.city.trim(), microMarket: text(f.microMarket),
      address: text(f.address), totalArea: num(f.totalArea), targetPrice: price,
      parkingSlots: num(f.parkingSlots), parkingCost: num(f.parkingCost), parkingRevenue: num(f.parkingRevenue),
    };
    const row: Record<string, unknown> = {
      code: input.code, name: input.name, city: input.city, micro_market: input.microMarket, address: input.address,
      total_area: input.totalArea, target_price: input.targetPrice,
      parking_slots: input.parkingSlots, parking_cost: input.parkingCost, parking_revenue: input.parkingRevenue,
      // Retired building-level copies (rent, seats, lock-in, average price, revenue): cleared on
      // save so a stale value can never resurface. The lease and floors are the only sources.
      handover_rent: null, current_rent: null, total_seats: null, lockin_end: null, lockin_status: null,
      avg_price: null, current_revenue: null,
    };
    void form.submit(validateBuilding(snapshot, input, editing?.id ?? null), () => {
      const db = createBrowserClient();
      return editing
        ? updateRow(db, 'op_buildings', editing.id, row, companyId)
        : insertRow(db, 'op_buildings', { ...row, company_id: companyId });
    });
  }

  const fromLease = lease ? `From the landlord lease (${lease.landlord}) — edit on the Landlord lease tab` : editing ? 'Add the landlord lease on the Landlord lease tab' : 'Add the landlord lease after saving';

  return (
    <ModalForm
      title={editing ? 'Edit building' : 'Add building'} submitLabel="Save"
      onClose={onClose} onSubmit={submit} busy={form.busy} attempt={form.attempt} formError={form.formError}
    >
      <div className="op-form-grid">
        <Field form={form} k="code" label="Code" value={f.code} onChange={set('code')} />
        <Field form={form} k="name" label="Name" value={f.name} onChange={set('name')} />
        <Field form={form} k="city" label="City" value={f.city} onChange={set('city')} />
        <Field form={form} k="microMarket" label="Micro-market" value={f.microMarket} onChange={set('microMarket')} />
        <Field form={form} k="address" label="Address" value={f.address} onChange={set('address')} />
        <Field form={form} k="totalArea" label="Leased area (sq ft)" type="number" value={f.totalArea} onChange={set('totalArea')} />
        {many
          ? <Computed label="Rent (₹ per month)" value={inForce.rent != null ? inr(inForce.rent) ?? String(inForce.rent) : 'Not set'}
              hint={`Total of ${inForce.leases.length} landlord leases in force (${inForce.leases.map((l) => l.landlord).join(', ')}) — edit on the Landlord lease tab`} />
          : <Computed label="Rent (₹ per month)" value={lease?.rent != null ? inr(lease.rent) ?? String(lease.rent) : 'Not set'}
              hint={lease?.rent != null && lease.escalationPct ? `${fromLease} · escalates ${lease.escalationPct}% a year` : fromLease} />}
        <Computed label="Lock-in ends" value={lock?.end ? fdate(lock.end) ?? lock.end : 'Not set'}
          hint={lock?.end && lease ? `Lease start ${fdate(lease.startDate)} + ${lease.lockinMonths} months` : fromLease} />
        <Computed label="Lock-in status" value={lock?.status ?? 'Not set'} hint={lock?.status ? `As of today (${fdate(today)})` : 'Shown once the lease has a lock-in period'} />
        <Computed label="Total billable seats" value={billable ? count(billable) ?? String(billable) : 'Not set'}
          hint={editing ? 'Sum of the floors — edit on the Floors tab' : 'Add floors after saving'} />
        <Field form={form} k="targetPrice" label="Target price per seat (₹ per month)" type="number" value={f.targetPrice} onChange={set('targetPrice')} />
        <Computed label="Target revenue (₹ per month)" value={target != null ? inr(target) ?? String(target) : 'Not set'}
          hint={target != null ? 'Calculated: billable seats on the floors × target price per seat' : 'Needs floors with billable seats and a target price'} />
        <Field form={form} k="parkingSlots" label="Parking slots" type="number" int value={f.parkingSlots} onChange={set('parkingSlots')} />
        <Field form={form} k="parkingCost" label="Parking cost to landlord (₹ per month)" type="number" value={f.parkingCost} onChange={set('parkingCost')} />
        <Field form={form} k="parkingRevenue" label="Parking revenue from clients (₹ per month)" type="number" value={f.parkingRevenue} onChange={set('parkingRevenue')} />
      </div>
    </ModalForm>
  );
}

/** A calculated, read-only value shown among the inputs. Not a form field: nothing here is saved as typed. */
function Computed({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <div className="op-field">
      {label}
      <output className="op-computed" aria-live="polite">{value}</output>
      <span className="op-computed-hint">{hint}</span>
    </div>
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
          table="op_buildings" id={editing.id} companyId={companyId} afterHref={routes.buildings()} data={snapshot}
          confirmText="Delete this building? A building that still has floors, a landlord lease, operating costs or documents cannot be deleted."
        />
      )}
      {open && <BuildingForm snapshot={snapshot} companyId={companyId} editing={editing} onClose={() => setOpen(false)} />}
    </>
  );
}

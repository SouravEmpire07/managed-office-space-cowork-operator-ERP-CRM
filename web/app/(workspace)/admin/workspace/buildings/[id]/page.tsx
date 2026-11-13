import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { BuildingActions } from '@/components/operator/forms/BuildingForm';
import { CostManager } from '@/components/operator/forms/CostForm';
import { AddFloorButton, FloorManager, FloorStackEdit } from '@/components/operator/forms/FloorForm';
import { LeaseManager } from '@/components/operator/forms/LeaseForm';
import { Badge } from '@/components/operator/cells';
import DocumentsTab, { type DocRow } from '@/components/operator/DocumentsTab';
import DataTable from '@/components/operator/DataTable';
import KeyFigures from '@/components/operator/KeyFigures';
import { FloorStack } from '@/components/operator/Occupancy';
import { PageHead, Section } from '@/components/operator/Page';
import Tabs from '@/components/operator/Tabs';
import { fdate } from '@/lib/operator/domain/dates';
import { buildingLockin, rentInForce } from '@/lib/operator/domain/finance';
import { count, inr } from '@/lib/operator/domain/format';
import { filterControlsFor, filterLine, serialiseFilters } from '@/lib/operator/filters';
import { hrefWith } from '@/lib/operator/nav';
import { routes } from '@/lib/operator/routes';
import { loadWorkspace, tabOf } from '@/lib/operator/server';
import { createServerClient } from '@/lib/operator/supabase/server';
import { BUILDING_TABS, buildingView } from '@/lib/operator/services/building';

export const dynamic = 'force-dynamic';

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

/** One line of a profile panel: label, value (or "Not available") and a small hint. */
function Row({ label, value, hint }: { label: string; value: ReactNode | null; hint?: string | null }) {
  return (
    <>
      <dt>{label}</dt>
      <dd>
        {value == null ? <span className="op-na">Not available</span> : value}
        {hint ? <span className="op-muted op-small"> {hint}</span> : null}
      </dd>
    </>
  );
}

export default async function BuildingPage({ params, searchParams }: Props) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const ws = await loadWorkspace(sp);
  if (!ws) return null;
  const tab = tabOf(sp.tab, BUILDING_TABS, 'floors');
  const v = buildingView(ws.snapshot, ws.filters, id, tab);
  if (!v) notFound();
  const b = v.building;
  const qs = serialiseFilters(ws.filters, ws.today);
  const line = filterLine(ws.filters, ws.snapshot, filterControlsFor(routes.building(id), null));
  const asOf = ws.filters.asOf;
  const docs = await loadDocs(b.id, ws.company.id);
  const edit = { snapshot: ws.snapshot, companyId: ws.company.id, buildingId: b.id };
  const table = v.tables[0];
  // Rent and lock-in come only from the head lease; billable seats only from the floors.
  const lock = buildingLockin(ws.snapshot, b, asOf);
  const lease = lock.lease;
  const inForce = rentInForce(ws.snapshot, b, asOf);
  const many = inForce.leases.length > 1;
  const st = v.buildingStats;

  return (
    <div className="op-page">
      <PageHead
        back={{ href: hrefWith(routes.buildings(), qs), label: 'All buildings' }}
        title={b.name}
        sub={<>{[b.code, b.microMarket, b.address, b.city].filter(Boolean).join(' · ')} {v.lockin && <Badge tone={v.lockin === 'In lock-in' ? 'occ' : 'pipe'}>{v.lockin}</Badge>}</>}
        actions={ws.canEdit ? (
          <>
            <BuildingActions snapshot={ws.snapshot} companyId={ws.company.id} editing={b} />
            <AddFloorButton {...edit} asOf={asOf} />
          </>
        ) : undefined}
      />
      <KeyFigures stats={v.stats} />

      <Section title="Floor stack">
        {ws.canEdit ? <FloorStackEdit {...edit} asOf={asOf} floors={v.floorStack} /> : <FloorStack floors={v.floorStack} />}
      </Section>

      <Section title="Building profile">
        <div className="op-cols3">
          <div className="op-panel">
            <h3>Rent and lock-in</h3>
            <dl className="op-kv">
              <Row label={many ? 'Landlords' : 'Landlord'} value={many ? inForce.leases.map((l) => l.landlord).join(', ') : lease?.landlord ?? null} hint={lease ? null : 'add it on the Landlord lease tab'} />
              {many
                ? <Row label="Lease rent" value={inForce.rent != null ? inr(inForce.rent) : null} hint={`total of ${inForce.leases.length} leases in force`} />
                : <Row label="Lease rent" value={lease?.rent != null ? inr(lease.rent) : null}
                    hint={lease && !inForce.leases.length ? `lease not in force on ${fdate(asOf)}` : lease?.escalationPct ? `escalates ${lease.escalationPct}% a year` : null} />}
              <Row label="Lease start" value={lease ? fdate(lease.startDate) : null} />
              <Row label="Lock-in period" value={lease?.lockinMonths != null ? `${lease.lockinMonths} months` : null} />
              <Row label="Lock-in status" value={lock.status} hint={lock.end ? `ends ${fdate(lock.end)} (from the lease)` : null} />
              <Row label="Landlord cost used" value={v.fin.land != null ? inr(v.fin.land) : null} hint={v.fin.landSource ? `from ${v.fin.landSource}${b.parkingCost ? ' + parking' : ''}` : v.fin.landWhy} />
            </dl>
          </div>
          <div className="op-panel">
            <h3>Space and pricing</h3>
            <dl className="op-kv">
              <Row label="Leased area" value={b.totalArea != null ? `${count(b.totalArea)} sq ft` : null} />
              <Row label="Total billable seats" value={st.rent ? count(st.rent) : null} hint={st.rent ? `sum of ${st.validN} floor${st.validN === 1 ? '' : 's'}` : 'add floors with billable seats'} />
              <Row label="Average price per seat" value={inr(v.price.value)} hint={v.price.source === 'calculated' ? `from ${v.price.seats} signed seats` : null} />
              <Row label="Target price per seat" value={inr(b.targetPrice)} />
              <Row label="Target revenue" value={inr(v.fin.potential)} hint="billable seats on the floors × target price" />
              <Row label="Current seat revenue" value={v.fin.revSource === 'none' ? null : inr(v.fin.seatRev)} hint={v.fin.revSource === 'calculated' ? 'from agreements' : null} />
            </dl>
          </div>
          <div className="op-panel">
            <h3>Car parking</h3>
            <dl className="op-kv">
              <Row label="Parking slots" value={count(b.parkingSlots)} />
              <Row label="Cost paid to landlord" value={inr(b.parkingCost)} />
              <Row label="Parking revenue" value={inr(b.parkingRevenue)} />
              <Row label="Net from parking" value={b.parkingRevenue != null || b.parkingCost != null ? inr((b.parkingRevenue || 0) - (b.parkingCost || 0)) : null} />
            </dl>
          </div>
        </div>
      </Section>

      <Tabs
        current={tab}
        hrefFor={(t) => hrefWith(routes.building(b.id), qs, t)}
        tabs={[
          { id: 'floors', label: `Floors (${v.counts.floors})` },
          { id: 'lease', label: `Landlord lease (${v.counts.leases})` },
          { id: 'costs', label: `Operating costs (${v.counts.costs})` },
          { id: 'clients', label: 'Clients' },
          { id: 'docs', label: `Documents (${docs.length})` },
        ]}
      />
      {tab === 'floors' && table && <FloorManager {...edit} table={table} filterLine={line} asOf={asOf} canEdit={ws.canEdit} />}
      {tab === 'lease' && table && <LeaseManager {...edit} table={table} filterLine={line} asOf={asOf} canEdit={ws.canEdit} />}
      {tab === 'costs' && table && <CostManager {...edit} table={table} filterLine={line} asOf={asOf} canEdit={ws.canEdit} />}
      {tab === 'clients' && table && <DataTable table={table} heading={null} filterLine={line} asOf={asOf} companyId={ws.company.id} empty="No clients in this building yet." />}
      {tab === 'docs' && <DocumentsTab docs={docs} companyId={ws.company.id} building={b} canEdit={ws.canEdit} />}
    </div>
  );
}

type DocQueryRow = {
  id: string; file_name: string; size_bytes: number | null; category: DocRow['category'];
  created_at: string; uploaded_by: string | null; scanned: boolean;
};

/** Document rows for a building, read with the caller's session (RLS), plus the uploader's name. */
async function loadDocs(buildingId: string, companyId: string): Promise<DocRow[]> {
  const db = await createServerClient();
  const { data } = await db
    .from('op_documents')
    .select('id, file_name, size_bytes, category, created_at, uploaded_by, scanned')
    .eq('building_id', buildingId).eq('company_id', companyId)
    .order('created_at', { ascending: false });
  const rows = (data ?? []) as DocQueryRow[];
  const ids = [...new Set(rows.map((r) => r.uploaded_by).filter((x): x is string => !!x))];
  const names = new Map<string, string>();
  if (ids.length) {
    const { data: ms } = await db.from('members').select('id, full_name, email').in('id', ids);
    for (const m of (ms ?? []) as { id: string; full_name: string | null; email: string }[]) names.set(m.id, m.full_name || m.email);
  }
  return rows.map((r) => ({
    id: r.id, fileName: r.file_name, sizeBytes: r.size_bytes, category: r.category, createdAt: r.created_at,
    uploadedBy: r.uploaded_by ? names.get(r.uploaded_by) ?? null : null, scanned: r.scanned === true,
  }));
}

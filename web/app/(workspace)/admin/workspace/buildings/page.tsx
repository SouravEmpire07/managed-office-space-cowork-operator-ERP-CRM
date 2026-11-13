import { BuildingActions } from '@/components/operator/forms/BuildingForm';
import DataTable from '@/components/operator/DataTable';
import { PageHead } from '@/components/operator/Page';
import { filterControlsFor, filterLine } from '@/lib/operator/filters';
import { routes } from '@/lib/operator/routes';
import { loadWorkspace } from '@/lib/operator/server';
import { buildingsView } from '@/lib/operator/services/buildings';

export const dynamic = 'force-dynamic';

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function BuildingsPage({ searchParams }: Props) {
  const ws = await loadWorkspace(searchParams);
  if (!ws) return null;
  const v = buildingsView(ws.snapshot, ws.filters);
  return (
    <div className="op-page">
      <PageHead
        title="Buildings and floors"
        sub="Every building and its floors. Open a building to manage floors, the landlord lease and operating costs."
        actions={ws.canEdit ? <BuildingActions snapshot={ws.snapshot} companyId={ws.company.id} /> : undefined}
      />
      {v.tables.map((t) => (
        <DataTable key={t.id} table={t} heading={null} filterLine={filterLine(ws.filters, ws.snapshot, filterControlsFor(routes.buildings(), null))} asOf={ws.filters.asOf} companyId={ws.company.id} />
      ))}
    </div>
  );
}

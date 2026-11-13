import DataTable from '@/components/operator/DataTable';
import KeyFigures from '@/components/operator/KeyFigures';
import { PageHead } from '@/components/operator/Page';
import { filterControlsFor, filterLine } from '@/lib/operator/filters';
import { routes } from '@/lib/operator/routes';
import { loadWorkspace } from '@/lib/operator/server';
import { trackerView } from '@/lib/operator/services/tracker';

export const dynamic = 'force-dynamic';

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function TrackerPage({ searchParams }: Props) {
  const ws = await loadWorkspace(searchParams);
  if (!ws) return null;
  const v = trackerView(ws.snapshot, ws.filters);
  return (
    <div className="op-page">
      <PageHead title="Lease tracker" sub="Lock-ins, notice deadlines, escalations, starts and ends for clients and landlords over the next 12 months." />
      <KeyFigures stats={v.stats} />
      <div className="mt-4">
        {v.tables.map((t) => (
          <DataTable key={t.id} table={t} heading={null} filterLine={filterLine(ws.filters, ws.snapshot, filterControlsFor(routes.tracker(), null))} asOf={ws.filters.asOf} companyId={ws.company.id} empty="Nothing due." />
        ))}
      </div>
    </div>
  );
}

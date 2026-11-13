import DataTable from '@/components/operator/DataTable';
import KeyFigures from '@/components/operator/KeyFigures';
import { PageHead } from '@/components/operator/Page';
import { filterControlsFor, filterLine } from '@/lib/operator/filters';
import { routes } from '@/lib/operator/routes';
import { loadWorkspace } from '@/lib/operator/server';
import { qualityView } from '@/lib/operator/services/quality';

export const dynamic = 'force-dynamic';

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function QualityPage({ searchParams }: Props) {
  const ws = await loadWorkspace(searchParams);
  if (!ws) return null;
  const v = qualityView(ws.snapshot, ws.filters);
  return (
    <div className="op-page">
      <PageHead title="Data quality" sub={'Gaps that stop a figure from being calculated. Missing values are shown as "not available", never as zero.'} />
      <KeyFigures stats={v.stats} />
      <div className="mt-4">
        {v.tables.map((t) => (
          <DataTable key={t.id} table={t} heading={null} filterLine={filterLine(ws.filters, ws.snapshot, filterControlsFor(routes.quality(), null))} asOf={ws.filters.asOf} companyId={ws.company.id} empty="No issues found." />
        ))}
      </div>
    </div>
  );
}

import { AgreementActions } from '@/components/operator/forms/AgreementForm';
import DataTable from '@/components/operator/DataTable';
import KeyFigures from '@/components/operator/KeyFigures';
import { PageHead } from '@/components/operator/Page';
import { filterControlsFor, filterLine } from '@/lib/operator/filters';
import { routes } from '@/lib/operator/routes';
import { loadWorkspace } from '@/lib/operator/server';
import { agreementsView } from '@/lib/operator/services/agreements';

export const dynamic = 'force-dynamic';

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function AgreementsPage({ searchParams }: Props) {
  const ws = await loadWorkspace(searchParams);
  if (!ws) return null;
  const v = agreementsView(ws.snapshot, ws.filters);
  return (
    <div className="op-page">
      <PageHead
        title="Agreements"
        sub="Stages run Prospect → Site visit done → LOI done → Term sheet signed → Agreement signed. Only Agreement signed counts as revenue. One agreement can place seats on several floors and buildings; its value is counted once."
        actions={ws.canEdit ? <AgreementActions snapshot={ws.snapshot} companyId={ws.company.id} /> : undefined}
      />
      <KeyFigures stats={v.stats} />
      <div className="mt-4">
        {v.tables.map((t) => (
          <DataTable key={t.id} table={t} heading={null} filterLine={filterLine(ws.filters, ws.snapshot, filterControlsFor(routes.agreements(), null))} asOf={ws.filters.asOf} companyId={ws.company.id} />
        ))}
      </div>
    </div>
  );
}

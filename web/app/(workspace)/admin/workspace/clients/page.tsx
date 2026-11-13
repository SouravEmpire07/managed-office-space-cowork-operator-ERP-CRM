import { TargetBars } from '@/components/operator/Charts';
import { ClientActions } from '@/components/operator/forms/ClientForm';
import DataTable from '@/components/operator/DataTable';
import KeyFigures from '@/components/operator/KeyFigures';
import { PageHead, Section } from '@/components/operator/Page';
import { filterControlsFor, filterLine, serialiseFilters } from '@/lib/operator/filters';
import { hrefWith } from '@/lib/operator/nav';
import { routes } from '@/lib/operator/routes';
import { loadWorkspace } from '@/lib/operator/server';
import { clientsView } from '@/lib/operator/services/clients';

export const dynamic = 'force-dynamic';

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function ClientsPage({ searchParams }: Props) {
  const ws = await loadWorkspace(searchParams);
  if (!ws) return null;
  const v = clientsView(ws.snapshot, ws.filters);
  const qs = serialiseFilters(ws.filters, ws.today);
  return (
    <div className="op-page">
      <PageHead
        title="Clients"
        sub="Each client's current revenue against target revenue, who manages them, and where they sit. Target revenue = occupied seats × the building's target price per seat."
        actions={ws.canEdit ? <ClientActions snapshot={ws.snapshot} companyId={ws.company.id} /> : undefined}
      />
      <KeyFigures stats={v.stats} />
      <div className="op-cols mt-4">
        <div className="op-panel">
          <h3>Current revenue against target, by client</h3>
          {v.byClient.length
            ? <TargetBars items={v.byClient.map((x) => ({ label: x.client.name, note: x.managers.join(', '), rev: x.rev, target: x.target, href: hrefWith(routes.client(x.client.id), qs) }))} />
            : <p className="op-muted">No clients with agreements in force for these filters.</p>}
          {v.unpriced.length > 0 && <p className="op-note">{v.unpriced.join(', ')}: some agreements have no price, so current revenue is incomplete.</p>}
        </div>
        <div className="op-panel">
          <h3>By account manager</h3>
          {v.byManager.length
            ? <TargetBars items={v.byManager.map((m) => ({ label: m.manager, note: `${m.clients} client${m.clients === 1 ? '' : 's'}${m.incomplete && m.rev ? ' · incomplete' : ''}`, rev: m.incomplete && !m.rev ? null : m.rev, target: m.target }))} />
            : <p className="op-muted">No data.</p>}
          <p className="op-small op-muted mb-0 mt-2.5">A client with agreements under two managers is split equally between them.</p>
        </div>
      </div>
      <Section title="All clients">
        {v.tables.map((t) => (
          <DataTable key={t.id} table={t} heading={null} filterLine={filterLine(ws.filters, ws.snapshot, filterControlsFor(routes.clients(), null))} asOf={ws.filters.asOf} companyId={ws.company.id} />
        ))}
      </Section>
    </div>
  );
}

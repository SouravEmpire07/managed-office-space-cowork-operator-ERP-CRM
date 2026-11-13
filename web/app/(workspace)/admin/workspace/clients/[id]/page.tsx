import { notFound } from 'next/navigation';
import { TargetBars } from '@/components/operator/Charts';
import { AgreementActions } from '@/components/operator/forms/AgreementForm';
import { ClientActions } from '@/components/operator/forms/ClientForm';
import DataTable from '@/components/operator/DataTable';
import KeyFigures from '@/components/operator/KeyFigures';
import { PageHead, Section } from '@/components/operator/Page';
import { inr } from '@/lib/operator/domain/format';
import { filterControlsFor, filterLine, serialiseFilters } from '@/lib/operator/filters';
import { hrefWith } from '@/lib/operator/nav';
import { routes } from '@/lib/operator/routes';
import { loadWorkspace } from '@/lib/operator/server';
import { clientView } from '@/lib/operator/services/clients';

export const dynamic = 'force-dynamic';

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function ClientPage({ params, searchParams }: Props) {
  const [{ id }, ws] = await Promise.all([params, loadWorkspace(searchParams)]);
  if (!ws) return null;
  const v = clientView(ws.snapshot, ws.filters, id);
  if (!v) notFound();
  const qs = serialiseFilters(ws.filters, ws.today);
  const line = filterLine(ws.filters, ws.snapshot, filterControlsFor(routes.client(id), null));
  const [where, agreements] = v.tables;
  return (
    <div className="op-page">
      <PageHead
        back={{ href: hrefWith(routes.clients(), qs), label: 'All clients' }}
        title={v.client.name}
        sub={<>Alias {v.client.alias} · {v.client.industry || 'Industry not recorded'} · Account / sales manager: <b className="font-semibold">{v.managers.length ? v.managers.join(', ') : 'not assigned'}</b></>}
        actions={ws.canEdit ? (
          <>
            <ClientActions snapshot={ws.snapshot} companyId={ws.company.id} editing={v.client} />
            <AgreementActions snapshot={ws.snapshot} companyId={ws.company.id} clientId={v.client.id} />
          </>
        ) : undefined}
      />
      <KeyFigures stats={v.stats} />
      {v.byLocation.length > 0 ? (
        <div className="op-panel mt-4">
          <h3>Current revenue against target, by location</h3>
          <TargetBars items={v.byLocation.map((x) => ({ label: x.label, rev: x.rev, target: x.target, href: hrefWith(routes.building(x.buildingId), qs) }))} />
          {v.fin.unalloc > 0 && (
            <p className="op-note">
              {v.fin.unalloc} contracted seat(s) are not on a floor yet, so they aren&apos;t in the bars above. They are in the totals: {inr(v.fin.unallocTarget)} of target revenue at this client&apos;s average target price.
            </p>
          )}
        </div>
      ) : (
        <div className="op-callout mt-4">No agreement in force yet, so there is no current revenue to compare with target.</div>
      )}
      <Section title="Where they sit">
        <DataTable table={where} heading={null} filterLine={line} asOf={ws.filters.asOf} companyId={ws.company.id} empty="No seats allocated yet." />
      </Section>
      <Section title="Agreements">
        <DataTable table={agreements} heading={null} filterLine={line} asOf={ws.filters.asOf} companyId={ws.company.id} empty="No agreements yet." />
      </Section>
    </div>
  );
}

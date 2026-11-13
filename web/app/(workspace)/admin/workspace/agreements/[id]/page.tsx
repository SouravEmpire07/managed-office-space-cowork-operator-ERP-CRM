import { notFound } from 'next/navigation';
import { AgreementActions } from '@/components/operator/forms/AgreementForm';
import { ChargeManager } from '@/components/operator/forms/ChargeForm';
import { Badge, StageBadge } from '@/components/operator/cells';
import DataTable from '@/components/operator/DataTable';
import { PageHead, Section } from '@/components/operator/Page';
import { fdate } from '@/lib/operator/domain/dates';
import { inr } from '@/lib/operator/domain/format';
import { filterControlsFor, filterLine, serialiseFilters } from '@/lib/operator/filters';
import { hrefWith } from '@/lib/operator/nav';
import { routes } from '@/lib/operator/routes';
import { loadWorkspace } from '@/lib/operator/server';
import { agreementView } from '@/lib/operator/services/agreements';

export const dynamic = 'force-dynamic';

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

const NA = <span className="op-na">Not available</span>;
const show = (v: string | null | undefined) => (v == null || v === '' ? NA : v);

export default async function AgreementPage({ params, searchParams }: Props) {
  const [{ id }, ws] = await Promise.all([params, loadWorkspace(searchParams)]);
  if (!ws) return null;
  const v = agreementView(ws.snapshot, ws.filters, id);
  if (!v) notFound();
  const a = v.agreement;
  const qs = serialiseFilters(ws.filters, ws.today);
  const line = filterLine(ws.filters, ws.snapshot, filterControlsFor(routes.agreement(id), null));
  const c = v.countedOnce;
  return (
    <div className="op-page">
      <PageHead
        back={{ href: hrefWith(routes.agreements(), qs), label: 'All agreements' }}
        title={<>{v.client.name} <StageBadge stage={a.stage} /></>}
        sub={`${a.workstations} seats · ${fdate(a.startDate)} to ${a.endDate ? fdate(a.endDate) : 'open-ended'}`}
        actions={ws.canEdit ? <AgreementActions snapshot={ws.snapshot} companyId={ws.company.id} editing={a} allocations={ws.snapshot.allocations.filter((x) => x.agreementId === a.id)} /> : undefined}
      />
      <div className="op-cols">
        <div className="op-panel">
          <h3>Dates and commercial terms</h3>
          <dl className="op-kv">
            <dt>Signed</dt><dd>{show(fdate(a.signedDate))}</dd>
            <dt>Start / end</dt><dd>{fdate(a.startDate)} → {a.endDate ? fdate(a.endDate) : 'Open'}</dd>
            <dt>Seats contracted</dt><dd>{a.workstations}</dd>
            <dt>Price per seat</dt><dd>{show(inr(a.pricePerWs))}{a.billing ? ` per ${a.billing === 'quarterly' ? 'quarter' : 'month'}` : ''}</dd>
            <dt>Monthly value</dt><dd><b>{show(inr(c.value))}</b></dd>
            <dt>Lock-in</dt><dd>{a.lockinMonths ? `${a.lockinMonths} months · ends ${fdate(v.lockinEnds)}` : NA}</dd>
            <dt>Notice period</dt><dd>{a.noticeMonths ? `${a.noticeMonths} months${v.noticeBy ? ` · give notice by ${fdate(v.noticeBy)}` : ''}` : NA}</dd>
            <dt>Security deposit</dt>
            <dd>{show(inr(a.deposit))}{a.deposit && c.value ? <span className="op-muted"> ({(a.deposit / c.value).toFixed(1)} months)</span> : null}</dd>
            <dt>Annual escalation</dt><dd>{a.escalationPct != null ? `${a.escalationPct}%` : NA}</dd>
            <dt>Account manager</dt><dd>{show(a.manager)}</dd>
            <dt>Broker</dt><dd>{a.broker ? `${a.broker}${a.brokerPct != null ? ` · ${a.brokerPct}%` : ''}` : NA}</dd>
          </dl>
        </div>
        <div className="op-panel">
          <h3>Value counted once</h3>
          <p className="op-small mb-2.5 mt-0">The contract value belongs to the agreement. Floors only receive a share by seats, so a client on two buildings is never counted twice.</p>
          <dl className="op-kv">
            <dt>Agreement value / month</dt><dd>{show(inr(c.value))}</dd>
            <dt>Seats allocated now</dt><dd>{c.seatsNow} of {a.workstations}{c.overAllocated ? <> <Badge tone="risk">over-allocated</Badge></> : null}</dd>
            <dt>Attributed to floors</dt><dd>{c.attributed != null ? inr(c.attributed) : <span className="op-na">Not available</span>}</dd>
            <dt>Not attributed</dt><dd>{c.notAttributed != null ? inr(c.notAttributed) : '—'}</dd>
          </dl>
          {a.stage !== 'agreement_signed' && <div className="op-callout op-callout-warn">Only Agreement signed counts as revenue and occupancy. Earlier stages are pipeline.</div>}
          {a.stage === 'agreement_signed' && a.startDate > ws.filters.asOf && <div className="op-callout">Agreement signed but starts later: shown as future committed, not as current revenue.</div>}
        </div>
      </div>
      <Section title="Seat allocations">
        {v.tables.map((t) => (
          <DataTable key={t.id} table={t} heading={null} filterLine={line} asOf={ws.filters.asOf} companyId={ws.company.id} empty="No seats allocated yet." />
        ))}
      </Section>
      <Section title="Charges">
        <ChargeManager snapshot={ws.snapshot} companyId={ws.company.id} agreementId={a.id} canEdit={ws.canEdit} filterLine={line} asOf={ws.filters.asOf} />
      </Section>
    </div>
  );
}

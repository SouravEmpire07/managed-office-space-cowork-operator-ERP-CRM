import Link from 'next/link';
import { MixBars, ProjectionChart, SplitBar, TargetBars } from '@/components/operator/Charts';
import DataTable from '@/components/operator/DataTable';
import KeyFigures from '@/components/operator/KeyFigures';
import { PageHead, Section } from '@/components/operator/Page';
import Tabs from '@/components/operator/Tabs';
import { fdate } from '@/lib/operator/domain/dates';
import { filterControlsFor, filterLine, serialiseFilters } from '@/lib/operator/filters';
import { hrefWith } from '@/lib/operator/nav';
import { routes } from '@/lib/operator/routes';
import { loadWorkspace, tabOf } from '@/lib/operator/server';
import { FINANCE_TABS, type FinanceTab, financeView } from '@/lib/operator/services/finance';

export const dynamic = 'force-dynamic';

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const TAB_LABEL: Record<FinanceTab, string> = {
  overview: 'Overview', pnl: 'Profit and loss', unit: 'Unit economics', cash: 'Deposits and brokerage', forecast: '12-month forecast',
};

const TAB_NOTE: Partial<Record<FinanceTab, string>> = {
  pnl: 'Monthly profit and loss by building. Any total with a missing part shows "Not available".',
  unit: 'Per-seat economics. Break-even occupancy = total monthly cost ÷ (rental seats × average price per seat). Headroom is how far occupancy sits above break-even.',
  cash: "Deposits, escalations and broker fees for agreements in force. Broker fee is estimated as the broker % of the first year's value.",
  forecast: 'Month-by-month forecast from signed agreements and recorded costs, with annual escalations applied on each anniversary. Costs, contribution and margin only include buildings with complete cost data; revenue includes every building.',
};

export default async function FinancePage({ searchParams }: Props) {
  const sp = await searchParams;
  const ws = await loadWorkspace(sp);
  if (!ws) return null;
  const tab = tabOf(sp.tab, FINANCE_TABS, 'overview');
  const v = financeView(ws.snapshot, ws.filters, tab);
  const qs = serialiseFilters(ws.filters, ws.today);
  const line = filterLine(ws.filters, ws.snapshot, filterControlsFor(routes.finance(), tab));
  const n = v.data.rows.length;
  const gaps = v.data.rows.filter((r) => r.totalCost == null).map((r) => r.building.code);
  const chartGaps = [...new Set(v.forecast.flatMap((p) => p.costGaps))];
  return (
    <div className="op-page">
      <PageHead
        title="Finance"
        sub={`Revenue, costs, contribution and cash commitments for ${n} building${n === 1 ? '' : 's'} on ${fdate(ws.filters.asOf)}, all per month unless stated.`}
        actions={<Link href={hrefWith(routes.reports(), qs, 'fin')} className="ca-btn ca-btn-ghost">Open reports</Link>}
      />
      <p className="op-note mb-3.5 mt-0">Showing: {line}</p>
      <KeyFigures stats={v.stats} />
      <Tabs current={tab} hrefFor={(t) => hrefWith(routes.finance(), qs, t)} tabs={FINANCE_TABS.map((id) => ({ id, label: TAB_LABEL[id] }))} />
      {tab === 'overview' && (
        <>
          <div className="op-cols">
            <div className="op-panel">
              <h3>Revenue against target, by building</h3>
              <TargetBars items={v.data.rows.map((r) => ({ label: r.building.name, note: r.building.code, rev: r.fin.rev, target: r.fin.potential, href: hrefWith(routes.building(r.building.id), qs) }))} />
            </div>
            <div className="op-panel">
              <h3>Where the money comes from</h3>
              <SplitBar items={v.mix} />
              <h3 className="mt-[18px]">Where the money goes</h3>
              <MixBars items={v.costBreakdown} />
              {gaps.length > 0 && <p className="op-note">Some costs for {gaps.join(', ')} are not recorded. Recorded amounts are shown here; nothing missing is counted as ₹0.</p>}
            </div>
          </div>
          <Section title="Next 12 months">
            <div className="op-panel">
              <p className="op-small op-muted mb-2 mt-0">Contracted revenue from signed agreements (including future starts, ends and annual escalations), against costs with landlord escalations. Pipeline is shown on top, dashed, because it isn&apos;t contracted.</p>
              <ProjectionChart months={v.forecast} />
              {chartGaps.length > 0 && <p className="op-note">The cost line leaves out {chartGaps.join(', ')}, where landlord or operating costs are not recorded.</p>}
            </div>
          </Section>
        </>
      )}
      {v.tables.map((t) => (
        <DataTable key={t.id} table={t} heading={null} note={TAB_NOTE[tab]} filterLine={line} asOf={ws.filters.asOf} companyId={ws.company.id} />
      ))}
    </div>
  );
}

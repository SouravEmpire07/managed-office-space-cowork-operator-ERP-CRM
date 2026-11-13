import DataTable from '@/components/operator/DataTable';
import KeyFigures from '@/components/operator/KeyFigures';
import { PageHead } from '@/components/operator/Page';
import Tabs from '@/components/operator/Tabs';
import { lakh, pct } from '@/lib/operator/domain/format';
import { filterControlsFor, filterLine, serialiseFilters } from '@/lib/operator/filters';
import { hrefWith } from '@/lib/operator/nav';
import { routes } from '@/lib/operator/routes';
import { loadWorkspace, tabOf } from '@/lib/operator/server';
import { REPORT_TABS, type ReportsTab, reportsView } from '@/lib/operator/services/reports';

export const dynamic = 'force-dynamic';

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const TAB_LABEL: Record<ReportsTab, string> = { fin: 'Building financials', occ: 'Occupancy by floor', pipe: 'Committed and pipeline' };
const TABLE_HEADING: Record<ReportsTab, string> = { fin: 'Financials by building (monthly)', occ: 'Occupancy by floor', pipe: 'Signed future starts and pipeline' };
const FOOTNOTE: Partial<Record<ReportsTab, string>> = {
  occ: 'Floors without billable seats recorded show "not available" and are left out of occupancy totals.',
  pipe: 'Signed future starts are committed but not current revenue. Pipeline is never contracted and is never added to revenue.',
};

export default async function ReportsPage({ searchParams }: Props) {
  const sp = await searchParams;
  const ws = await loadWorkspace(sp);
  if (!ws) return null;
  const tab = tabOf(sp.tab, REPORT_TABS, 'fin');
  const v = reportsView(ws.snapshot, ws.filters, tab);
  const qs = serialiseFilters(ws.filters, ws.today);
  const line = filterLine(ws.filters, ws.snapshot, filterControlsFor(routes.reports(), tab));
  const max = Math.max(1, ...v.breakdown.map((x) => x.fin.rev));
  return (
    <div className="op-page">
      <PageHead title="Reports and exports" sub="Exports contain exactly the rows and figures on screen, with the filters written at the top of the file." />
      <p className="op-note mb-1 mt-0">Showing: {line}</p>
      <Tabs current={tab} hrefFor={(t) => hrefWith(routes.reports(), qs, t)} tabs={REPORT_TABS.map((id) => ({ id, label: TAB_LABEL[id] }))} />
      {tab === 'fin' && (
        <>
          <div className="mb-3.5"><KeyFigures stats={v.stats} /></div>
          <div className="op-panel mb-3.5">
            <h3>Where each building&apos;s revenue goes</h3>
            {v.breakdown.map(({ building: b, fin: f }) => (
              <div key={b.id} className="my-2.5">
                <div className="op-target-head">
                  <span>{b.name}</span>
                  <span className="op-muted">
                    {lakh(f.rev)}
                    {!f.rev ? ` · no revenue yet, contribution ${f.contrib != null ? lakh(f.contrib) : 'not available'}` : f.contrib != null ? ` · ${pct(f.margin)} margin` : ' · contribution not available'}
                  </span>
                </div>
                <div className="op-bar" style={{ height: 16, width: `${(f.rev / max) * 100}%`, minWidth: '2%' }}>
                  {f.contrib != null && f.rev > 0 ? (
                    <>
                      <i className="op-seg-ink" style={{ width: `${((f.land ?? 0) / f.rev) * 100}%` }} />
                      <i className="op-seg-pipe" style={{ width: `${((f.op ?? 0) / f.rev) * 100}%` }} />
                      <i className="op-seg-occ" style={{ width: `${(Math.max(0, f.contrib) / f.rev) * 100}%` }} />
                    </>
                  ) : (
                    <i style={{ width: '100%', background: 'var(--op-line2)' }} />
                  )}
                </div>
              </div>
            ))}
            <div className="op-legend">
              <span><i className="op-seg-ink" />Landlord rent, CAM and parking</span>
              <span><i className="op-seg-pipe" />Operating costs</span>
              <span><i className="op-seg-occ" />Contribution</span>
              <span><i style={{ background: 'var(--op-line2)' }} />Breakdown not available</span>
            </div>
          </div>
        </>
      )}
      {v.tables.map((t) => (
        <DataTable key={t.id} table={t} heading={TABLE_HEADING[tab]} filterLine={line} asOf={ws.filters.asOf} companyId={ws.company.id} />
      ))}
      {FOOTNOTE[tab] && <p className="op-small op-muted">{FOOTNOTE[tab]}</p>}
    </div>
  );
}

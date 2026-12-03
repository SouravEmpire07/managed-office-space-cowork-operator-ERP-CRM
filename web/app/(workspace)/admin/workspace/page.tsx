import Link from 'next/link';
import { BuildingActions } from '@/components/operator/forms/BuildingForm';
import KeyFigures from '@/components/operator/KeyFigures';
import { OccupancyBar, OccupancyLegend } from '@/components/operator/Occupancy';
import { PageHead } from '@/components/operator/Page';
import { fdate } from '@/lib/operator/domain/dates';
import { count, pct } from '@/lib/operator/domain/format';
import { serialiseFilters } from '@/lib/operator/filters';
import { hrefWith } from '@/lib/operator/nav';
import { routes } from '@/lib/operator/routes';
import { loadWorkspace } from '@/lib/operator/server';
import { overviewView } from '@/lib/operator/services/overview';
import { whoLabel } from '@/lib/operator/services/tracker';

export const dynamic = 'force-dynamic';

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function WorkspaceOverview({ searchParams }: Props) {
  const ws = await loadWorkspace(searchParams);
  if (!ws) return null;
  const v = overviewView(ws.snapshot, ws.filters);
  const qs = serialiseFilters(ws.filters, ws.today);
  const n = v.byBuilding.length;
  return (
    <div className="op-page">
      <PageHead
        title="Portfolio overview"
        sub={`Occupancy and money across ${n} building${n === 1 ? '' : 's'} on ${fdate(ws.filters.asOf)}. Occupancy only counts floors with billable seats recorded.`}
        actions={ws.canEdit ? <BuildingActions snapshot={ws.snapshot} companyId={ws.company.id} /> : undefined}
      />
      <KeyFigures stats={v.stats} />
      <div className="op-cols mt-[18px]">
        <div className="op-panel">
          <h3>Occupancy by building</h3>
          {n === 0 && <p className="op-muted">No buildings match the filters.</p>}
          <ul className="op-list">
            {v.byBuilding.map(({ building: b, stats: st }) => (
              <li key={b.id} className="block">
                <Link href={hrefWith(routes.building(b.id), qs)} className="mb-1.5 flex justify-between gap-3 no-underline">
                  <span><b className="font-semibold">{b.name}</b> <span className="op-muted">{b.code} · {b.city}</span></span>
                  <span>
                    {st.rent
                      ? <>{count(st.occValid)} / {count(st.rent)} · <b className="font-semibold">{pct(st.occPct)}</b></>
                      : <span className="op-na">Not available</span>}
                  </span>
                </Link>
                <OccupancyBar occ={st.occValid} com={st.com} pipe={st.pipe} rentable={st.rent || null} />
              </li>
            ))}
          </ul>
          <OccupancyLegend />
        </div>
        <div className="op-panel">
          <h3>Needs attention</h3>
          <ul className="op-list">
            {v.attention.events.length === 0 && <li className="op-muted">Nothing due in the next 90 days.</li>}
            {v.attention.events.map((e) => (
              <li key={`${e.ref}-${e.type}-${e.date}`} className="block">
                <Link href={hrefWith(e.href, qs)} className="flex items-center justify-between gap-3 no-underline">
                  <span>{e.type}<br /><span className="op-muted op-small">{whoLabel(e.who)}</span></span>
                  <span className={`op-badge ${e.days <= 30 ? 'op-b-risk' : 'op-b-pipe'}`}>{e.days === 0 ? 'today' : `${e.days} days`}</span>
                </Link>
              </li>
            ))}
            <li>
              <span>{v.attention.errors} errors and {v.attention.warnings} warnings in your data</span>
              <Link href={hrefWith(routes.quality(), qs)} className="ca-btn ca-btn-ghost ca-btn-sm">Review</Link>
            </li>
          </ul>
          <Link href={hrefWith(routes.tracker(), qs)} className="ca-btn ca-btn-ghost ca-btn-sm op-btn-text mt-1.5">Open lease tracker</Link>
        </div>
      </div>
    </div>
  );
}

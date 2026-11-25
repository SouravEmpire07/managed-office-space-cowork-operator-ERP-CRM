import type { ReactNode } from 'react';
import type { FloorStats } from '@/lib/operator/domain/capacity';
import type { Floor } from '@/lib/operator/domain/types';

/**
 * Occupancy in the Operator Dashboard's colours: occupied, future committed, pipeline,
 * and vacant as the track. Over capacity is an outline plus a badge.
 */

const w = (x: number, of: number) => Math.min(100, (x / of) * 100);

function segments(occ: number, com: number, pipe: number, rentable: number) {
  const o = w(occ, rentable);
  const c = w(com, rentable);
  const p = Math.max(0, Math.min(w(pipe, rentable), 100 - o - c));
  return (
    <>
      <i className="op-seg-occ" style={{ width: `${o}%` }} />
      <i className="op-seg-com" style={{ width: `${c}%` }} />
      <i className="op-seg-pipe" style={{ width: `${p}%` }} />
    </>
  );
}

export function OccupancyBar({ occ, com, pipe, rentable, over = false }: { occ: number; com: number; pipe: number; rentable: number | null; over?: boolean }) {
  if (!rentable) return <div className="op-bar" aria-hidden />;
  return (
    <div
      className={`op-bar${over ? ' op-over' : ''}`}
      role="img"
      aria-label={`Occupied ${occ}, committed ${com}, pipeline ${pipe}, of ${rentable} rentable`}
      title={`Occupied ${occ} · Committed ${com} · Pipeline ${pipe} · Billable ${rentable}`}
    >
      {segments(occ, com, pipe, rentable)}
    </div>
  );
}

export function OccupancyLegend() {
  return (
    <div className="op-legend">
      <span><i className="op-seg-occ" />Occupied (agreement signed, in force)</span>
      <span><i className="op-seg-com" />Future committed (agreement signed, starts later)</span>
      <span><i className="op-seg-pipe" />Pipeline (prospect to signed, not contracted)</span>
      <span><i className="op-swatch-vac" />Vacant</span>
    </div>
  );
}

const floorName = (f: Floor) => (f.label === 'G' ? 'Ground' : f.label === 'B' ? 'Basement' : `Floor ${f.label}`);

/**
 * An elevation of the building, top floor first: a roof line, one slab per floor and a
 * ground line. `slabAction` (owners only) wraps a slab's content in its edit control.
 */
export function FloorStack({ floors, slabAction }: {
  floors: { floor: Floor; code: string; stats: FloorStats }[];
  slabAction?: (floor: Floor, slab: ReactNode) => ReactNode;
}) {
  // No floors: say so, without the roof and ground lines of an elevation that has nothing in it.
  if (floors.length === 0) {
    return <div className="op-elev"><p className="op-muted m-0">No floors yet. Add the first floor.</p></div>;
  }
  return (
    <div className="op-elev">
      <div className="op-roof" />
      {floors.map(({ floor, code, stats }) => {
        const slab = (
          <div
            className={`op-slab${!floor.leasable ? ' op-off' : !stats.valid ? ' op-unk' : ''}`}
            title={floor.type ?? undefined}
            role="img"
            aria-label={stats.valid ? `Occupied ${stats.occ}, committed ${stats.com}, pipeline ${stats.pipe}, of ${stats.rentable} rentable` : stats.reason ?? floor.type ?? undefined}
          >
            {stats.valid && stats.rentable ? segments(stats.occ, stats.com, stats.pipe, stats.rentable) : null}
          </div>
        );
        return (
          <div key={floor.id} className="op-stack-row">
            <div className="op-stack-lab"><b>{floorName(floor)}</b>{code}</div>
            {slabAction ? slabAction(floor, slab) : slab}
            <div className="op-stack-num">
              {stats.valid ? (
                <>
                  {stats.occ} occ · {stats.com} com · {stats.pipe} pipe <span className="op-muted">/ {stats.rentable}</span>
                  {stats.over > 0 && <span className="op-badge op-b-risk op-over-tag">+{stats.over} over</span>}
                </>
              ) : (
                <span className="op-na">{stats.reason}</span>
              )}
            </div>
          </div>
        );
      })}
      <div className="op-ground" />
      <OccupancyLegend />
      <div className="op-legend">
        <span><i style={{ background: 'repeating-linear-gradient(135deg, transparent 0 3px, var(--op-line2) 3px 5px)' }} />Not leasable</span>
        <span><i style={{ border: '1px dashed var(--op-ink3)' }} />Capacity not recorded: not counted in occupancy</span>
      </div>
    </div>
  );
}

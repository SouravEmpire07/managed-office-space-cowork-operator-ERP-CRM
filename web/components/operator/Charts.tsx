import Link from 'next/link';
import { inr, lakh, pct } from '@/lib/operator/domain/format';
import type { FinanceData } from '@/lib/operator/domain/finance';

/** Hand-written SVG and CSS bars — no chart library. Colours are the Workspace tokens. */

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Current revenue against target per item; more than 10% below target reads amber. */
export function TargetBars({ items }: { items: { label: string; note?: string; rev: number | null; target: number | null; href?: string }[] }) {
  if (!items.length) return <p className="op-muted">Nothing in force for these filters.</p>;
  const max = Math.max(1, ...items.map((i) => Math.max(i.rev || 0, i.target || 0)));
  return (
    <div>
      {items.map((i, k) => {
        const r = i.rev || 0;
        const ratio = i.target && i.rev != null ? r / i.target : null;
        const head = (
          <div className="op-target-head">
            <span className="truncate"><span className="font-semibold">{i.label}</span>{i.note ? <span className="op-muted"> {i.note}</span> : null}</span>
            <span>
              {i.rev == null ? <span className="op-na">Not available</span> : lakh(r)}
              <span className="op-muted"> of {i.target != null ? lakh(i.target) : 'Not available'}{ratio != null ? ` · ${pct(ratio)}` : ''}</span>
            </span>
          </div>
        );
        return (
          <div key={k} className="op-target-row">
            {i.href ? <Link href={i.href} className="no-underline">{head}</Link> : head}
            <div className="op-target" title={`${i.rev == null ? 'Not available' : inr(r)} of ${i.target != null ? inr(i.target) : 'Not available'}`}>
              <i className={ratio != null && ratio < 0.9 ? 'op-below' : undefined} style={{ width: `${(r / max) * 100}%` }} />
              {i.target != null && <b style={{ left: `calc(${(i.target / max) * 100}% - 1px)` }} />}
            </div>
          </div>
        );
      })}
      <div className="op-legend">
        <span><i className="op-seg-occ" />At or near target</span>
        <span><i className="op-seg-pipe" />More than 10% below target</span>
        <span><i style={{ width: 3, background: 'var(--op-ink)' }} />Target</span>
      </div>
    </div>
  );
}

const SEG = ['op-seg-occ', 'op-seg-com', 'op-seg-pipe', 'op-seg-ink'] as const;
export type Seg = (typeof SEG)[number];

/** One stacked bar split into parts, with a legend row per part. */
export function SplitBar({ items }: { items: { label: string; value: number; seg?: Seg }[] }) {
  const total = items.reduce((s, i) => s + Math.max(i.value, 0), 0);
  if (!total) return <p className="op-muted">Nothing recorded.</p>;
  return (
    <div>
      <div className="op-bar" style={{ height: 14 }}>
        {items.map((i, k) => <i key={i.label} className={i.seg ?? SEG[k % SEG.length]} style={{ width: `${(Math.max(i.value, 0) / total) * 100}%` }} title={`${i.label}: ${inr(i.value)}`} />)}
      </div>
      <ul className="op-list mt-2">
        {items.map((i, k) => (
          <li key={i.label}>
            <span className="op-legend m-0"><span><i className={i.seg ?? SEG[k % SEG.length]} />{i.label}</span></span>
            <span>{inr(i.value)} <span className="op-muted">({pct(i.value / total)})</span></span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Share bars, one row per item (cost breakdown). */
export function MixBars({ items }: { items: { label: string; value: number }[] }) {
  const total = items.reduce((s, i) => s + i.value, 0);
  if (!total) return <p className="op-muted">Nothing recorded.</p>;
  const max = Math.max(...items.map((i) => i.value));
  return (
    <div>
      {items.map((i) => (
        <div key={i.label} className="op-target-row">
          <div className="op-target-head"><span>{i.label}</span><span>{inr(i.value)} <span className="op-muted">({pct(i.value / total)})</span></span></div>
          <div className="op-target"><i style={{ width: `${(i.value / max) * 100}%`, background: 'var(--op-ink2)' }} /></div>
        </div>
      ))}
    </div>
  );
}

/** 12-month projection: contracted bars, dashed pipeline on top, costs as a line. */
export function ProjectionChart({ months }: { months: FinanceData['proj'] }) {
  const W = 760, H = 240, pl = 52, pr = 12, pt = 16, pb = 34;
  const max = Math.max(1, ...months.map((p) => Math.max(p.rev + p.pipe, p.cost))) * 1.1;
  const slot = (W - pl - pr) / Math.max(1, months.length);
  const bw = slot * 0.62;
  const x = (i: number) => pl + i * slot;
  const y = (v: number) => pt + (H - pt - pb) * (1 - v / max);
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => t * max);
  const label = (d: string) => `${MONTHS[Number(d.slice(5, 7)) - 1]} ${d.slice(2, 4)}`;
  return (
    <div>
      <svg className="op-chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="12-month projection of contracted revenue, pipeline and costs">
        {ticks.map((t) => (
          <g key={t}>
            <line x1={pl} x2={W - pr} y1={y(t)} y2={y(t)} stroke="var(--op-line)" />
            <text x={pl - 8} y={y(t) + 4} textAnchor="end">{(t / 1e5).toFixed(0)} L</text>
          </g>
        ))}
        {months.map((p, i) => {
          const bx = x(i) + (slot - bw) / 2;
          return (
            <g key={p.date}>
              <rect x={bx} y={y(p.rev)} width={bw} height={y(0) - y(p.rev)} fill="var(--op-occ)">
                <title>{`${label(p.date)}: contracted ${lakh(p.rev)}${p.pipe ? `, pipeline ${lakh(p.pipe)}` : ''}, costs ${lakh(p.cost)}`}</title>
              </rect>
              {p.pipe > 0 && <rect x={bx} y={y(p.rev + p.pipe)} width={bw} height={y(p.rev) - y(p.rev + p.pipe)} fill="var(--op-pipe-bg)" stroke="var(--op-pipe)" strokeDasharray="3 2" />}
              <text x={x(i) + slot / 2} y={H - 12} textAnchor="middle">{label(p.date)}</text>
            </g>
          );
        })}
        <polyline fill="none" stroke="var(--op-risk)" strokeWidth="2" points={months.map((p, i) => `${x(i) + slot / 2},${y(p.cost)}`).join(' ')} />
        {months.map((p, i) => <circle key={p.date} cx={x(i) + slot / 2} cy={y(p.cost)} r="3" fill="var(--op-risk)" />)}
      </svg>
      <div className="op-legend">
        <span><i className="op-seg-occ" />Contracted revenue</span>
        <span><i style={{ background: 'var(--op-pipe-bg)', border: '1px dashed var(--op-pipe)' }} />Pipeline (not contracted)</span>
        <span><i style={{ height: 2, background: 'var(--op-risk)' }} />Costs</span>
      </div>
    </div>
  );
}

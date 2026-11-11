import type { Stat } from '@/lib/operator/services/table';
import { NotAvailable, statText } from './cells';

/** The joined stat tiles at the top of a screen: label, figure, and an optional small line. */
export default function KeyFigures({ stats }: { stats: Stat[] }) {
  if (!stats.length) return null;
  return (
    <dl className="op-stats">
      {stats.map((s) => {
        const t = statText(s);
        return (
          <div key={s.key} className="op-stat">
            <dt className="op-stat-l">{s.label}</dt>
            <dd className={`op-stat-v${s.tone && t != null ? ` op-tone-${s.tone}` : ''}`}>{t == null ? <NotAvailable /> : t}</dd>
            {s.sub && <dd className="op-stat-s m-0">{s.sub}</dd>}
          </div>
        );
      })}
    </dl>
  );
}

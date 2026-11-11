'use client';

import { STAGES, STAGE_LABEL } from '@/lib/operator/domain/stages';
import type { Stage } from '@/lib/operator/domain/types';

/** Five-stage multi-select with the demo's shortcuts. Only "Agreement signed" is revenue. */
export default function StageSelect({ value, onChange }: { value: Stage[]; onChange: (next: Stage[]) => void }) {
  const summary =
    value.length === STAGES.length ? 'All'
      : value.length === 0 ? 'None'
        : value.length === 1 ? STAGE_LABEL[value[0]]
          : `${value.length} of ${STAGES.length}`;
  const toggle = (st: Stage, on: boolean) => onChange(STAGES.filter((x) => (x === st ? on : value.includes(x))));
  return (
    <div>
      <details className="op-stages">
        <summary>Stages: {summary}</summary>
        <div className="op-stages-menu" role="group" aria-label="Stages">
          {STAGES.map((st) => (
            <label key={st}>
              <input type="checkbox" checked={value.includes(st)} onChange={(e) => toggle(st, e.target.checked)} />
              {STAGE_LABEL[st]}{st === 'agreement_signed' ? ' (revenue)' : ''}
            </label>
          ))}
          <div className="op-stages-quick">
            <button type="button" className="op-linkbtn" onClick={() => onChange([...STAGES])}>All</button>
            <button type="button" className="op-linkbtn" onClick={() => onChange(['agreement_signed'])}>Agreement signed only</button>
            <button type="button" className="op-linkbtn" onClick={() => onChange(STAGES.filter((x) => x !== 'agreement_signed'))}>Pipeline only</button>
          </div>
        </div>
      </details>
    </div>
  );
}

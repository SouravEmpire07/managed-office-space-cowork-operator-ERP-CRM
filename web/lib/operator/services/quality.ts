import { dataIssues, type Issue } from '../domain/quality';
import type { Snapshot } from '../domain/types';
import type { Filters } from '../filters';
import { routes } from '../routes';
import { type Stat, stat, type Table, text } from './table';

/** Data quality: every gap that stops a figure from being calculated. Demo: `P.quality`. */

export type QualityView = { stats: Stat[]; tables: Table[] };

const RANK: Record<Issue['sev'], number> = { bad: 0, warn: 1, info: 2 };
export const SEVERITY_LABEL: Record<Issue['sev'], string> = { bad: 'Error', warn: 'Warning', info: 'Info' };

const hrefOf = (i: Issue) => (i.target.kind === 'building' ? routes.building(i.target.id) : routes.agreement(i.target.id));

export function qualityView(s: Snapshot, f: Filters): QualityView {
  const iss = dataIssues(s, f.asOf).sort((p, q) => RANK[p.sev] - RANK[q.sev]);
  return {
    stats: [
      stat('Errors', 'num', iss.filter((i) => i.sev === 'bad').length, { tone: 'risk' }),
      stat('Warnings', 'num', iss.filter((i) => i.sev === 'warn').length, { tone: 'pipe' }),
      stat('Info', 'num', iss.filter((i) => i.sev === 'info').length),
    ],
    tables: [{
      id: 'quality',
      title: 'Data quality',
      headers: [{ label: 'Severity' }, { label: 'Area' }, { label: 'Record' }, { label: 'Finding' }],
      // Severity's raw value is the demo's code (bad/warn/info); the page renders SEVERITY_LABEL.
      rows: iss.map((i) => ({ href: hrefOf(i), cells: [{ ...text(i.sev), display: SEVERITY_LABEL[i.sev] }, text(i.area), text(i.ref), text(i.msg)] })),
      foot: null,
    }],
  };
}

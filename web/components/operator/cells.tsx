import type { ReactNode } from 'react';
import { fdate } from '@/lib/operator/domain/dates';
import { count, inr, lakh, NOT_AVAILABLE, pct } from '@/lib/operator/domain/format';
import { STAGE_LABEL } from '@/lib/operator/domain/stages';
import type { Stage } from '@/lib/operator/domain/types';
import type { Cell, Stat } from '@/lib/operator/services/table';

/** How a cell or key figure reads on screen. Formatting only — the value never changes. */
export function cellText(c: Cell): string | null {
  if (c.display != null) return c.display;
  if (c.value == null) return null;
  if (c.value === '') return '';
  switch (c.kind) {
    case 'money': return inr(Number(c.value));
    case 'num': return count(Number(c.value));
    case 'decimal': return Number(c.value).toFixed(1);
    case 'pct': return pct(Number(c.value));
    case 'date': return fdate(String(c.value));
    case 'stage': return STAGE_LABEL[c.value as Stage] ?? String(c.value);
    default: return String(c.value);
  }
}

/** Headline money is in lakhs (the demo's register); tables and exports stay in whole rupees. */
export function statText(s: Stat): string | null {
  if (s.value == null) return null;
  if (typeof s.value === 'string') return s.value;
  if (s.kind === 'money') return s.exact ? inr(s.value) : lakh(s.value);
  return s.kind === 'pct' ? pct(s.value) : count(s.value);
}

/** A missing figure: never ₹0. The reason, when known, is a tooltip. */
export function NotAvailable({ reason }: { reason?: string | null }) {
  return <span className="op-na" title={reason ?? undefined}>{NOT_AVAILABLE}</span>;
}

export type BadgeTone = 'occ' | 'com' | 'pipe' | 'risk' | 'mute' | 'acc' | 'ok';

export function Badge({ tone, children }: { tone: BadgeTone; children: ReactNode }) {
  return <span className={`op-badge op-b-${tone}`}>{children}</span>;
}

const STAGE_TONE: Record<Stage, BadgeTone> = {
  agreement_signed: 'occ', term_signed: 'acc', loi: 'pipe', site_visit: 'pipe', prospect: 'mute',
};

export function StageBadge({ stage }: { stage: Stage }) {
  return <Badge tone={STAGE_TONE[stage] ?? 'mute'}>{STAGE_LABEL[stage] ?? stage}</Badge>;
}

/**
 * The on-screen dress of a table cell, decided from the cell and its column: stages,
 * agreement status, lock-in, severity and "when" read as badges. Purely presentational:
 * the exported value is still the plain text.
 */
export function cellNode(c: Cell, header: string): ReactNode {
  const t = cellText(c);
  if (t == null) return <NotAvailable />;
  if (c.kind === 'stage') return <StageBadge stage={c.value as Stage} />;
  if (header === 'When' && typeof c.value === 'number') {
    const d = c.value;
    return <Badge tone={d < 0 ? 'mute' : d <= 30 ? 'risk' : d <= 90 ? 'pipe' : 'acc'}>{t}</Badge>;
  }
  if (c.kind !== 'text' || t === '') return t;
  switch (header) {
    case 'Status':
      if (t === 'In force') return <span className="op-dot">{t}</span>;
      if (t === 'Upcoming') return <span className="op-dot op-dot-up">{t}</span>;
      if (t === 'Ready') return <Badge tone="ok">{t}</Badge>;
      return t;
    case 'Lock-in':
      return <Badge tone={t === 'In lock-in' ? 'occ' : 'pipe'}>{t}</Badge>;
    case 'Severity':
      return <Badge tone={t === 'Error' ? 'risk' : t === 'Warning' ? 'pipe' : 'mute'}>{t}</Badge>;
    case 'Type':
      return t === 'Not leasable' ? <Badge tone="mute">{t}</Badge> : t;
    default:
      return t;
  }
}

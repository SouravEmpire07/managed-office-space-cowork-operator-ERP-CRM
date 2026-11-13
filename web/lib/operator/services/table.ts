import { fdate } from '../domain/dates';
import { count, inr, NOT_AVAILABLE, pct as pctText } from '../domain/format';
import { STAGE_LABEL } from '../domain/stages';
import type { Stage } from '../domain/types';

/**
 * The view-model for every table and key figure a Workspace screen shows. Services build
 * these from the domain; components render them; exports serialise exactly the same
 * object — so a file can never disagree with the screen.
 */

export type CellKind = 'money' | 'num' | 'decimal' | 'pct' | 'text' | 'stage' | 'date';
/** `code`: for stage cells, compare as the stage code instead of its label (see `stageCode`). */
export type Cell = { kind: CellKind; value: number | string | null; href?: string; code?: true; display?: string };
/** `display` overrides only what the screen shows; exports and comparisons use the value. */
/** `id` is the record behind the row, set where the screen lets an owner click a row to edit it. */
export type Row = { href?: string; id?: string; cells: Cell[] };
export type Table = {
  id: string;
  title: string;
  headers: { label: string; numeric?: boolean }[];
  rows: Row[];
  foot: Cell[] | null;
};

/** A key figure. `key` is stable (slug of the demo's label) so copy can change freely. */
export type Tone = 'occ' | 'com' | 'pipe' | 'risk' | 'ok';
/**
 * `sub` is the small line under the figure, `tone` colours the figure, and `exact` shows a
 * money figure in whole rupees instead of the headline lakh format.
 */
export type Stat = {
  key: string; label: string; kind: 'money' | 'num' | 'pct' | 'text'; value: number | string | null;
  sub?: string | null; tone?: Tone; exact?: true;
};
export type StatExtra = { sub?: string | null; tone?: Tone | null; exact?: true };

export const money = (n: number | null): Cell => ({ kind: 'money', value: n });
export const num = (n: number | null): Cell => ({ kind: 'num', value: n });
export const pct = (n: number | null): Cell => ({ kind: 'pct', value: n });
/** A number shown to one decimal place (rent per sq ft, months covered). */
export const decimal = (n: number | null): Cell => ({ kind: 'decimal', value: n });
export const text = (s: string | null | undefined, href?: string): Cell =>
  ({ kind: 'text', value: s == null || s === '' ? null : s, ...(href ? { href } : {}) });
/** An intentionally empty cell (e.g. a label column in a totals row) — exports as '', not "Not available". */
export const blank = (): Cell => ({ kind: 'text', value: '' });
/** A stage, shown and exported as its label. */
export const stage = (st: Stage): Cell => ({ kind: 'stage', value: st });
/** A stage whose raw (demo-comparison) value is its code — the demo's "clients in building" table exports codes. */
export const stageCode = (st: Stage): Cell => ({ kind: 'stage', value: st, code: true });
export const date = (d: string | null): Cell => ({ kind: 'date', value: d });

/**
 * The value the demo itself exports for a cell (`cell()/money()/num()/pc()/txt()` → `v`).
 * Used by the golden comparison; stages stay as codes.
 */
export function rawValue(c: Cell): string | number {
  if (c.value == null) return NOT_AVAILABLE;
  if (c.value === '') return '';
  switch (c.kind) {
    case 'money':
    case 'num':
      return Math.round(Number(c.value));
    case 'decimal':
      return Math.round(Number(c.value) * 10) / 10;
    case 'pct':
      return Math.round(Number(c.value) * 1000) / 10;
    case 'date':
      return fdate(String(c.value)) ?? NOT_AVAILABLE;
    case 'stage':
      return c.code ? c.value : STAGE_LABEL[c.value as Stage] ?? c.value;
    default:
      return c.value;
  }
}

/** The value written into an exported file: like `rawValue`, but stages read as their labels. */
export function exportValue(c: Cell): string | number {
  if (c.kind === 'stage' && typeof c.value === 'string') return STAGE_LABEL[c.value as Stage] ?? c.value;
  return rawValue(c);
}

export const statKey = (label: string): string =>
  label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

export const stat = (label: string, kind: Stat['kind'], value: Stat['value'], extra: StatExtra = {}): Stat => ({
  key: statKey(label), label, kind, value,
  ...(extra.sub ? { sub: extra.sub } : {}),
  ...(extra.tone ? { tone: extra.tone } : {}),
  ...(extra.exact ? { exact: true as const } : {}),
});

/** What a person reads in a cell — the screen and the PDF export both use this. */
export function cellText(c: Cell): string | null {
  if (c.display != null) return c.display;
  if (c.value == null) return null;
  if (c.value === '') return '';
  switch (c.kind) {
    case 'money': return inr(Number(c.value));
    case 'num': return count(Number(c.value));
    case 'decimal': return Number(c.value).toFixed(1);
    case 'pct': return pctText(Number(c.value));
    case 'date': return fdate(String(c.value));
    case 'stage': return STAGE_LABEL[c.value as Stage] ?? String(c.value);
    default: return String(c.value);
  }
}

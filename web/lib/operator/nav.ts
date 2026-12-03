import { FILTER_KEYS } from './filters';

/** Helpers for the company-admin sidebar while it shows the Workspace entries. */

export const WORKSPACE_ROOT = '/admin/workspace';

export const isWorkspacePath = (pathname: string): boolean =>
  pathname === WORKSPACE_ROOT || pathname.startsWith(`${WORKSPACE_ROOT}/`);

/** The root (Overview) is active only on itself; every other entry also owns its sub-pages. */
export function ownsPath(itemHref: string, pathname: string): boolean {
  if (itemHref === WORKSPACE_ROOT) return pathname === WORKSPACE_ROOT;
  return pathname === itemHref || pathname.startsWith(`${itemHref}/`);
}

/** Carries the filter parameters (and nothing else, e.g. not `tab`) onto a Workspace link. */
export function withFilters(href: string, search: string): string {
  const from = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  const keep = new URLSearchParams();
  for (const k of FILTER_KEYS) {
    const v = from.get(k);
    if (v) keep.set(k, v);
  }
  const qs = keep.toString();
  return qs ? `${href}?${qs}` : href;
}

/**
 * A Workspace link that keeps the current filters, plus an optional `?tab=`. A path that
 * already carries a query (e.g. `routes.building(id, 'lease')`) is merged, never given a
 * second `?` (that read as tab="lease?city=…" and dropped every filter).
 */
export function hrefWith(path: string, filtersQuery: string, tab?: string): string {
  const [base, existing = ''] = path.split('?');
  const p = new URLSearchParams(existing);
  new URLSearchParams(filtersQuery).forEach((v, k) => p.set(k, v));
  if (tab) p.set('tab', tab);
  const qs = p.toString();
  return qs ? `${base}?${qs}` : base;
}

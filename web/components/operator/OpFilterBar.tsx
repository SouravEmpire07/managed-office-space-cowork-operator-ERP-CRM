'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useRef, useState, useTransition } from 'react';
import type { Filters } from '@/lib/operator/filters';
import { parseFilters, serialiseFilters } from '@/lib/operator/filters';
import type { Building, Stage } from '@/lib/operator/domain/types';
import { THEME_COOKIE, THEME_MAX_AGE, type Theme } from '@/lib/operator/theme';
import StageSelect from './StageSelect';

/**
 * The Workspace filter bar. It holds no business state: every change rewrites the URL
 * and the server re-renders with the new filters, so every screen and export reads the
 * same `?as_of&city&building&stages&q`.
 */
type Props = { today: string; buildings: Building[]; theme: Theme };

export default function OpFilterBar({ today, buildings, theme: initialTheme }: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();
  // Layouts never see the query string, so the bar parses it here with the same rules the pages use.
  const filters = useMemo(
    () => parseFilters(Object.fromEntries(search.entries()), { buildings }, today),
    [search, buildings, today],
  );
  const cities = useMemo(() => [...new Set(buildings.map((b) => b.city))].sort(), [buildings]);
  const [, startTransition] = useTransition();
  const [q, setQ] = useState(filters.q);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [theme, setTheme] = useState<Theme>(initialTheme);
  const bar = useRef<HTMLDivElement>(null);

  // The toggle flips `.op-root` immediately and writes the cookie the layout reads next time.
  function toggleTheme() {
    const next: Theme = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    bar.current?.closest('.op-root')?.setAttribute('data-theme', next);
    document.cookie = `${THEME_COOKIE}=${next}; path=/; max-age=${THEME_MAX_AGE}; samesite=lax`;
  }

  const go = (next: Filters) => {
    const qs = serialiseFilters(next, today);
    // Tabs (?tab=) belong to the page, not the filters: keep them.
    const tab = new URLSearchParams(window.location.search).get('tab');
    const all = new URLSearchParams(qs);
    if (tab) all.set('tab', tab);
    const s = all.toString();
    startTransition(() => router.replace(s ? `${pathname}?${s}` : pathname, { scroll: false }));
  };

  useEffect(() => setQ(filters.q), [filters.q]);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  const inCity = useMemo(() => buildings.filter((b) => !filters.city || b.city === filters.city), [buildings, filters.city]);
  const isDefault = filters.asOf === today && !filters.city && !filters.buildingId && !filters.q && filters.stages.length === 5;

  return (
    <div ref={bar} className="op-filter" role="search" aria-label="Workspace filters">
      <label>
        As of
        <input
          type="date"
          value={filters.asOf}
          onChange={(e) => e.target.value && go({ ...filters, asOf: e.target.value })}
        />
      </label>
      <label>
        City
        <select value={filters.city ?? ''} onChange={(e) => go({ ...filters, city: e.target.value || null, buildingId: null })}>
          <option value="">All</option>
          {cities.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
      </label>
      <label>
        Building
        <select value={filters.buildingId ?? ''} onChange={(e) => go({ ...filters, buildingId: e.target.value || null })}>
          <option value="">All</option>
          {inCity.map((b) => <option key={b.id} value={b.id}>{b.code} · {b.name}</option>)}
        </select>
      </label>
      <StageSelect value={filters.stages} onChange={(stages: Stage[]) => go({ ...filters, stages })} />
      <label>
        <span className="sr-only">Search</span>
        <input
          type="search"
          value={q}
          placeholder="Search clients, managers"
          onChange={(e) => {
            const v = e.target.value;
            setQ(v);
            if (timer.current) clearTimeout(timer.current);
            timer.current = setTimeout(() => go({ ...filters, q: v.trim() }), 180);
          }}
        />
      </label>
      {!isDefault && (
        <button type="button" className="ca-btn ca-btn-ghost ca-btn-sm op-btn-text" onClick={() => go({ asOf: today, city: null, buildingId: null, stages: ['prospect', 'site_visit', 'loi', 'term_signed', 'agreement_signed'], q: '' })}>
          Clear filters
        </button>
      )}
      <div className="op-env">
        <span className="op-badge op-b-prod">Production</span>
        <button type="button" className="ca-btn ca-btn-ghost ca-btn-sm" aria-label="Toggle dark mode" onClick={toggleTheme}>
          {theme === 'dark' ? 'Light' : 'Dark'}
        </button>
      </div>
    </div>
  );
}

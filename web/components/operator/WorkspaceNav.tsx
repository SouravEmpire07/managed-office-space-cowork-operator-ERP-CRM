'use client';

import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useId, useState, type ReactNode } from 'react';
import { ownsPath, withFilters } from '@/lib/operator/nav';
import { WORKSPACE_NAV, routes } from '@/lib/operator/routes';
import { RAIL_COOKIE, RAIL_MAX_AGE } from '@/lib/operator/theme';
import { createBrowserClient } from '@/lib/operator/supabase/client';

type Props = {
  companyName: string;
  email: string;
  roleLabel: string;
  /** The stored rail preference, resolved on the server so there is no flash. */
  initialCollapsed: boolean;
};

/**
 * Workspace navigation at every width: a rail from md up, a top bar plus drawer below.
 *
 * `data-ws` is what operator.css styles (the dark-green sidebar). The open/shut choice
 * is a cookie the layout reads on the server; the toggle writes it and flips local
 * state in the same click.
 */
export default function WorkspaceNav({ companyName, email, roleLabel, initialCollapsed }: Props) {
  const pathname = usePathname();
  const search = useSearchParams();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(initialCollapsed);
  const [busy, setBusy] = useState(false);
  const drawerId = useId();
  const railNavId = useId();

  // Navigating closes the drawer; on a phone it is the whole screen.
  useEffect(() => { setOpen(false); }, [pathname]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  function toggleRail() {
    const next = !collapsed;
    setCollapsed(next);
    document.cookie = `${RAIL_COOKIE}=${next ? 'shut' : 'open'}; path=/; max-age=${RAIL_MAX_AGE}; samesite=lax`;
  }

  async function signOut() {
    // Not reset on success: the navigation is under way and a second click must not fire again.
    setBusy(true);
    await createBrowserClient().auth.signOut();
    router.push('/admin/login');
    router.refresh();
  }

  /** The label is always in the DOM; collapsed it is visually hidden and the icon stands in. */
  const links = (shut: boolean) => (
    <div className="flex flex-col gap-0.5">
      <Link href="/admin/projects" title={shut ? 'Company admin' : undefined} className="ca-nav-item mb-2">
        {shut ? <BackIcon /> : <span aria-hidden>← </span>}
        <span className={shut ? 'sr-only' : undefined}>Company admin</span>
      </Link>
      {WORKSPACE_NAV.map((item) => (
        <div key={item.href}>
          {item.group && !shut && <p className="ca-micro mb-1 mt-3 px-3">{item.group}</p>}
          <Link
            // Workspace links keep the filter bar's state (as-of date, city, building, stages, search).
            href={withFilters(item.href, search.toString())}
            aria-current={ownsPath(item.href, pathname) ? 'page' : undefined}
            title={shut ? item.label : undefined}
            className="ca-nav-item"
          >
            {shut && (item.href === routes.overview() ? <DeskIcon /> : <DotIcon />)}
            <span className={shut ? 'sr-only' : undefined}>
              {item.label}
              {item.note && !shut && <span className="ca-nav-req">{item.note}</span>}
            </span>
          </Link>
        </div>
      ))}
    </div>
  );

  const head = (markOnly: boolean): ReactNode => (
    markOnly ? (
      <>
        <span aria-hidden className="ca-mark" />
        <span className="sr-only">{companyName}</span>
      </>
    ) : (
      <div className="flex min-w-0 items-center gap-2.5">
        <span aria-hidden className="ca-mark" />
        <span className="min-w-0">
          <span className="ca-wordmark block truncate" title={companyName}>{companyName}</span>
          <span className="ca-ws-prod">Operator Dashboard</span>
        </span>
      </div>
    )
  );

  const foot = (shut: boolean) => (
    <div className={`ca-foot border-t py-3 ${shut ? 'flex justify-center px-2' : 'px-3'}`}>
      {shut ? (
        <button
          type="button" onClick={signOut} disabled={busy}
          aria-label="Sign out" title={`Sign out — ${email}`} className="ca-icon-btn"
        >
          <SignOutIcon />
        </button>
      ) : (
        <>
          <p className="ca-num ca-micro truncate" title={email}>{email}</p>
          <div className="mt-0.5 flex items-center justify-between gap-2">
            <span className="ca-micro">{roleLabel}</span>
            <button type="button" onClick={signOut} disabled={busy} className="ca-quiet -mr-1.5">
              {busy ? 'Signing out' : 'Sign out'}
            </button>
          </div>
        </>
      )}
    </div>
  );

  return (
    <>
      {/* md and up: the rail */}
      <aside
        data-collapsed={collapsed || undefined}
        data-ws
        className="ca-rail hidden shrink-0 flex-col overflow-hidden md:flex"
      >
        <div
          className={`ca-head flex ${
            collapsed ? 'flex-col items-center gap-3 px-2 py-5' : 'items-start justify-between gap-2 px-4 py-5'
          }`}
        >
          {head(collapsed)}
          <button
            type="button"
            onClick={toggleRail}
            aria-expanded={!collapsed}
            aria-controls={railNavId}
            aria-label={collapsed ? 'Expand the sidebar' : 'Collapse the sidebar'}
            title={collapsed ? 'Expand the sidebar' : 'Collapse the sidebar'}
            className={`ca-icon-btn ${collapsed ? '' : '-mr-1.5 mt-px'}`}
          >
            <Chevron pointing={collapsed ? 'right' : 'left'} />
          </button>
        </div>
        <nav id={railNavId} className={`flex min-h-0 flex-1 flex-col overflow-y-auto ${collapsed ? 'px-2.5' : 'px-3'}`}>
          {links(collapsed)}
        </nav>
        {foot(collapsed)}
      </aside>

      {/* below md: a top bar, and the same nav in a drawer */}
      <header data-ws className="ca-head flex shrink-0 items-center gap-3 px-4 py-3 md:hidden">
        <div className="min-w-0 flex-1">{head(false)}</div>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-controls={drawerId}
          className="ca-btn ca-btn-ghost ca-btn-sm shrink-0"
        >
          Menu
        </button>
      </header>

      {open && (
        <div className="fixed inset-0 z-40 md:hidden">
          <button
            type="button"
            aria-label="Close the menu"
            onClick={() => setOpen(false)}
            className="absolute inset-0 h-full w-full bg-[rgba(6,11,10,0.4)]"
          />
          <div id={drawerId} data-ws className="absolute inset-y-0 left-0 flex w-[264px] max-w-[86vw] flex-col">
            <div className="ca-head flex items-start justify-between gap-2 px-4 py-5">
              {head(false)}
              <button type="button" onClick={() => setOpen(false)} className="ca-quiet -mr-1.5">Close</button>
            </div>
            <nav className="flex min-h-0 flex-1 flex-col overflow-y-auto px-3">{links(false)}</nav>
            {foot(false)}
          </div>
        </div>
      )}
    </>
  );
}

/* Glyphs: only the collapsed rail uses these; the label stays in the DOM either way. */

const G = {
  'aria-hidden': true as const,
  viewBox: '0 0 24 24',
  width: 17,
  height: 17,
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.5,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
};

function Chevron({ pointing }: { pointing: 'left' | 'right' }) {
  return (
    <svg {...G} width={16} height={16} strokeWidth={1.8}>
      {pointing === 'left' ? <path d="M14.5 5 8 12l6.5 7" /> : <path d="M9.5 5 16 12l-6.5 7" />}
    </svg>
  );
}

function DeskIcon() {
  return (
    <svg {...G}>
      <path d="M3 9h18" />
      <path d="M5 9v10M19 9v10" />
      <path d="M8 9V6.5A1.5 1.5 0 0 1 9.5 5h5A1.5 1.5 0 0 1 16 6.5V9" />
    </svg>
  );
}

function BackIcon() {
  return <svg {...G}><path d="M14.5 5 8 12l6.5 7" /></svg>;
}

function DotIcon() {
  return <svg {...G}><circle cx="12" cy="12" r="3" /></svg>;
}

function SignOutIcon() {
  return (
    <svg {...G}>
      <path d="M9.5 21H5.5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
      <path d="m16 16.5 4.5-4.5L16 7.5" />
      <path d="M20.5 12H9.5" />
    </svg>
  );
}

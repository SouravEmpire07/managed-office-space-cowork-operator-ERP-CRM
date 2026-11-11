import Link from 'next/link';
import localFont from 'next/font/local';
import { cookies } from 'next/headers';
import type { ReactNode } from 'react';
import { Suspense } from 'react';
import OpFilterBar from '@/components/operator/OpFilterBar';
import Toaster from '@/components/operator/Toast';
import WorkspaceNav from '@/components/operator/WorkspaceNav';
import '@/components/operator/workspace-shell.css';
import '@/components/operator/operator.css';
import { todayInKolkata } from '@/lib/operator/domain/dates';
import { workspaceScope, workspaceSnapshot } from '@/lib/operator/server';
import { RAIL_COOKIE, THEME_COOKIE, themeOf } from '@/lib/operator/theme';

export const dynamic = 'force-dynamic';

export const metadata = { title: 'Workspace', robots: { index: false, follow: false } };

/** Rethink Sans, Workspace only: next/font emits it just for the routes under this layout. */
const rethinkSans = localFont({
  src: [
    { path: '../../../../assets/fonts/RethinkSans-VariableFont_wght.ttf', weight: '400 800', style: 'normal' },
    { path: '../../../../assets/fonts/RethinkSans-Italic-VariableFont_wght.ttf', weight: '400 800', style: 'italic' },
  ],
  variable: '--ca-font-sans',
  display: 'swap',
  fallback: ['ui-sans-serif', 'system-ui', 'Segoe UI', 'sans-serif'],
});

/**
 * Workspace — the Operator Dashboard add-on.
 *
 * It sits in its OWN route group, so it does not inherit `(admin)/admin/layout.tsx`:
 * the admin dashboard's shell, sidebar and styles are untouched, and nothing here
 * reaches them. The URL is still /admin/workspace, so proxy.ts guards it like every
 * other /admin/* page (signed in, active admin, right host).
 *
 * This layout adds the Workspace gates (`workspaceScope`: an active `public.members`
 * row, a company in scope, the add-on switched on — 404 otherwise), the subscription
 * lock, the rail, the filter bar, and `.op-root`, which carries the palette and theme.
 *
 * The shell is one viewport tall and never scrolls itself; the page scrolls inside
 * <main>. Theme and rail state are server-read cookies, so there is no flash.
 */
export default async function WorkspaceLayout({ children }: { children: ReactNode }) {
  const scope = await workspaceScope();
  const shell = `ca-shell ${rethinkSans.variable} flex h-dvh flex-col overflow-hidden`;

  if (!scope) {
    return (
      <div className={shell}>
        <div className="op-root" data-theme="light">
          <div className="op-page">
            <h1 className="ca-title">Workspace</h1>
            <p className="op-sub mt-2">Open a company&rsquo;s own admin address to see its Workspace.</p>
            <Link href="/admin/platform" className="ca-btn ca-btn-ghost mt-4">Go to Overview</Link>
          </div>
        </div>
      </div>
    );
  }

  const { ctx, company } = scope;
  const store = await cookies();
  const theme = themeOf(store.get(THEME_COOKIE)?.value);

  return (
    <div className={shell}>
      {/* Archivo, Workspace headings only. fonts.googleapis.com / fonts.gstatic.com are already in the CSP. */}
      <link
        rel="stylesheet"
        precedence="default"
        href="https://fonts.googleapis.com/css2?family=Archivo:wdth,wght@62..125,400..700&display=swap"
      />
      <a
        href="#workspace-main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-[80] focus:rounded-md focus:bg-white focus:px-3 focus:py-2 focus:text-[13px] focus:font-semibold"
      >
        Skip to content
      </a>
      <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden md:flex-row">
        <Suspense fallback={null}>
          <WorkspaceNav
            companyName={company.name}
            email={ctx.member.email}
            roleLabel={ctx.isStaff ? 'Platform staff' : ctx.member.is_owner ? 'Owner' : 'Member'}
            initialCollapsed={store.get(RAIL_COOKIE)?.value === 'shut'}
          />
        </Suspense>
        <main id="workspace-main" className="flex min-h-0 min-w-0 flex-1 flex-col">
          <div className="min-h-0 min-w-0 flex-1 overflow-y-auto">
            <div className="op-root" data-theme={theme}>
              {scope.paused ? (
                <div className="op-page">
                  <h1 className="ca-title">Workspace is paused</h1>
                  <p className="op-sub mt-2">
                    {company.name}&rsquo;s subscription is not active, so Workspace is locked. Your data is kept.
                    Contact Xplore SFT to restore access.
                  </p>
                </div>
              ) : (
                <>
                  <Suspense fallback={<div className="op-filter" aria-hidden />}>
                    <OpFilterBar
                      today={todayInKolkata()}
                      buildings={(await workspaceSnapshot(company.id)).buildings}
                      theme={theme}
                    />
                  </Suspense>
                  {children}
                  <Toaster />
                </>
              )}
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}

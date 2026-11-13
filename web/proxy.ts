import { createServerClient } from '@supabase/ssr'
import { type NextRequest, NextResponse } from 'next/server'
import type { Database } from '@/types/database'
import { V1_SCHEMA } from '@/lib/supabase/schema'
import {
  companySlugFromHost,
  isMarketingHost,
  adminScopeFromHost,
  adminHostForSlug,
  type AdminScope,
} from '@/lib/tenant'

// ─────────────────────────────────────────────────────────────────────────
// Host-based routing (multi-tenant).
//
// * admin.<anything> (production: admin.booksft.xploresft.com) serves ONLY
//   the admin dashboard. On every other host the /admin/* paths 404.
// * Every other host maps to exactly ONE company (tenant):
//     {slug}.xploresft.com  → that company
//     {slug}.localhost      → that company (dev)
//     booksft.xploresft.com, localhost, *.vercel.app → the default company
//   All public paths are then rewritten into the internal /[company]/...
//   route tree: nava.xploresft.com/manchanbale/plan → /nava/manchanbale/plan.
//   The company slug NEVER appears in the visible URL — links in the app are
//   host-relative and unprefixed.
// * Legacy /project/{slug}... URLs 301 to the new prefix-less /{slug}... form.
// ─────────────────────────────────────────────────────────────────────────

function hostnameOf(request: NextRequest): string {
  return (request.headers.get('host') ?? '').split(':')[0].toLowerCase()
}

// Auth + authorization gate for the /admin/* route tree.
//
// SECURITY: being authenticated is NOT enough — the user must be an active row in
// public.admins. (Supabase Auth can mint `authenticated` sessions for non-admins;
// RLS now also enforces is_admin(), this is the matching app-layer gate.) The
// second factor is an email OTP enforced at sign-in (/admin/login): the browser
// session is only minted after the OTP is verified, so no AAL2 check is needed here.
// Which COMPANY an admin manages is decided by admins.company_id via RLS, not here.
async function guardAdmin(request: NextRequest, scope: AdminScope): Promise<NextResponse> {
  const { pathname } = request.nextUrl

  let supabaseResponse = NextResponse.next({ request })

  const supabase = createServerClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      // Same `archive` schema as every other v1 client (lib/supabase/schema.ts).
      // `public` belongs to v2 and has its own, DIFFERENT `companies` rows, so
      // without this the gate checked admins/companies against the wrong tables.
      db: { schema: V1_SCHEMA },
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))
          supabaseResponse = NextResponse.next({ request })
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          )
        },
      },
    }
  )

  const {
    data: { user },
  } = await supabase.auth.getUser()

  const isLoginPage = pathname === '/admin/login'
  const isForgotPasswordPage = pathname === '/admin/forgot-password'
  // Pages reachable without an admin session (sign in / recover password).
  const isPublicAuthPage = isLoginPage || isForgotPasswordPage

  if (pathname === '/admin') {
    return NextResponse.redirect(
      new URL(scope.type === 'platform' ? '/admin/platform' : '/admin/projects', request.url),
    )
  }

  // Not signed in → only the public auth pages are reachable.
  if (!user) {
    if (isPublicAuthPage) return supabaseResponse
    return NextResponse.redirect(new URL('/admin/login', request.url))
  }

  // Signed in → must be an active admin.
  const { data: admin } = await supabase
    .from('admins')
    .select('id, company_id')
    .eq('id', user.id)
    .eq('is_active', true)
    .maybeSingle()

  if (!admin) {
    // Authenticated but not an admin: allow only the public auth pages (to sign in
    // as an admin / recover); block the rest. RLS already denies data access.
    if (isPublicAuthPage) return supabaseResponse
    return NextResponse.redirect(new URL('/admin/login', request.url))
  }

  // ── Host ↔ admin match ───────────────────────────────────────────────────
  // The platform host is for super-admins (company_id null); a tenant host is
  // for that company's admins (supers may browse any tenant host). A company
  // admin on the wrong host is sent to their own admin host — not an error
  // page, since the usual cause is a bookmarked/typed URL.
  // The session cookie is host-only and does NOT follow them, so the target is
  // that host's /admin/login (which forwards a signed-in admin onwards). The
  // login page itself relocates company admins BEFORE minting a session, so
  // this branch is only reached by stale sessions / typed URLs.
  if (!isPublicAuthPage && admin.company_id !== null) {
    const { data: ownCompany, error: companyErr } = await supabase
      .from('companies')
      .select('slug')
      .eq('id', admin.company_id)
      .maybeSingle()
    if (companyErr) {
      // Transient lookup failure: we can't tell which host is theirs. Don't sign them out
      // (the session is fine) and don't redirect (login → projects → login would loop).
      return new NextResponse('Admin is temporarily unavailable. Please refresh in a moment.', {
        status: 503,
        headers: { 'Retry-After': '5', 'Cache-Control': 'no-store' },
      })
    }
    const ownSlug = ownCompany?.slug
    const onWrongHost =
      scope.type === 'platform' || (scope.type === 'tenant' && scope.slug !== ownSlug)
    if (onWrongHost && ownSlug) {
      const url = request.nextUrl.clone()
      url.host = adminHostForSlug(ownSlug, request.headers.get('host'))
      url.pathname = '/admin/login'
      url.search = '?relocated=1'
      return NextResponse.redirect(url)
    }
    if (onWrongHost) {
      // Their company row is gone (the lookup succeeded but found nothing), so
      // there is no host to send them to. Redirecting a still-signed-in admin to
      // /admin/login would bounce them straight back here (login → projects →
      // login …). End THIS browser's session (scope 'local' — not every device's)
      // so the login page can render.
      await supabase.auth.signOut({ scope: 'local' })
      const res = NextResponse.redirect(new URL('/admin/login', request.url))
      supabaseResponse.cookies.getAll().forEach((c) => res.cookies.set(c))
      return res
    }
  }

  // Admin and signed in → don't leave them sitting on the login page.
  if (isLoginPage) {
    return NextResponse.redirect(
      new URL(scope.type === 'platform' ? '/admin/platform' : '/admin/projects', request.url),
    )
  }

  return supabaseResponse
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl
  const host = hostnameOf(request)
  const isLocal = host === 'localhost' || host === '127.0.0.1'
  // Dedicated admin hosts: admin.booksft.* (platform) and {slug}.admin.* /
  // admin.{slug}.* (tenant). Bare localhost also resolves to a platform scope
  // but is NOT a dedicated admin host — its public paths stay a tenant site.
  const adminScope = adminScopeFromHost(host)
  const isAdminHost = adminScope !== null && !isLocal
  const isAdminPath = pathname === '/admin' || pathname.startsWith('/admin/')

  // ── Admin routing ────────────────────────────────────────────────────────
  if (isAdminHost && adminScope) {
    // Dedicated admin host: bare root enters the admin app; everything /admin*
    // is gated. Anything else falls through to the default tenant below.
    if (pathname === '/') {
      return NextResponse.redirect(new URL('/admin', request.url))
    }
    if (isAdminPath) return guardAdmin(request, adminScope)
  } else if (isAdminPath) {
    // Local dev keeps /admin on localhost (no subdomain needed) — platform scope.
    if (isLocal && adminScope) return guardAdmin(request, adminScope)
    // Public hosts: admin does not exist → 404.
    const url = request.nextUrl.clone()
    url.pathname = '/admin-not-available' // unmatched route → renders not-found (404)
    return NextResponse.rewrite(url)
  }

  // ── BookSFT marketing site: booksft.* is the product's own landing page ──
  // ('booksft' is a reserved company slug, so this host can never be a tenant;
  //  legacy NAVA URLs indexed on this host are intentionally let go — the
  //  marketing tree 404s anything it doesn't define. booksft.localhost in dev.)
  if (isMarketingHost(host)) {
    const url = request.nextUrl.clone()
    url.pathname = `/booksft${pathname === '/' ? '' : pathname}`
    return NextResponse.rewrite(url)
  }

  // ── Legacy URLs: /project/{slug}... → /{slug}... (301, keeps old links/SEO) ─
  if (pathname === '/project' || pathname.startsWith('/project/')) {
    const url = request.nextUrl.clone()
    url.pathname = pathname.slice('/project'.length) || '/'
    return NextResponse.redirect(url, 301)
  }

  // ── Tenant rewrite: prefix every public path with the host's company ─────
  const companySlug = companySlugFromHost(host)
  const url = request.nextUrl.clone()
  url.pathname = `/${companySlug}${pathname === '/' ? '' : pathname}`
  return NextResponse.rewrite(url)
}

export const config = {
  // Run on every request except Next internals, API routes and static files
  // (anything with a dot: /favicon.ico, /sitemap.xml, /images/…). API routes
  // resolve their tenant from the Host header themselves.
  matcher: ['/((?!api|_next|.*\\..*).*)'],
}

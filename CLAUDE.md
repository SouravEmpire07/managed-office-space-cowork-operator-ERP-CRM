PDIM XPLORE - Project Reference

Property inventory website for NAVA by Xsquared.
Public site plus admin dashboard. Code lives under `web/`.

Use this file as a compact operating guide. For full detail, read only the
specific docs/files needed for the task.

Keeping This File Useful
- When you fix a non-obvious bug caused by a subtle constraint, coordinate
  system quirk, event propagation issue, or architectural invariant, add a
  short note here so future agents don't repeat it. One or two lines max —
  the invariant and why, not a full explanation.
- Do NOT add things agents can fetch themselves: DB schema (use Supabase MCP
  `execute_sql`/`list_tables`), storage buckets (`list_storage_buckets`),
  deployed URLs, or anything derivable from reading source files.

Working Style (read first)
- NO SYCOPHANCY. If a requested change, or anything the user proposes, is not a good
  idea, not good practice, or not recommended, OBJECT — say so plainly, explain why,
  and propose the better alternative. Do not blindly implement. The user has explicitly
  asked to be pushed back on; agreeing just to be agreeable is a failure, not politeness.
  After raising the concern, defer to the user's final decision.
- DELETE DEAD CODE ON SIGHT. If you find a component, export, helper, route, or file with
  zero references anywhere in the repo, remove it — don't leave it "just in case"; git has
  the history. Verify first with a repo-wide search for EVERY exported symbol (not just the
  filename), since a file can be dead while one of its exports is still imported elsewhere.
  Drop the now-empty directory too, and run `tsc --noEmit` after. Dead code is not harmless:
  a stale duplicate of a live component (e.g. two pricing panels with opposite formulas) will
  eventually be read as the source of truth and produce wrong data.

Core Stack
- Next.js 16 App Router, TypeScript, Tailwind CSS v4.
- Supabase PostgreSQL, Auth, Storage, Realtime.
- Public location map: MapLibre GL JS + Maptiler.
- Dedicated site-plan viewer: image/plot viewer using stored pixel coordinates.
- Admin polygon mapping: Leaflet CRS.Simple.
- Animation: GSAP + ScrollTrigger + Lenis on public pages only.
- 360 tours: Pannellum.
- Package manager: pnpm.

Hard Rules
- **⛔ CRITICAL: Do NOT push to git or Vercel unless the user explicitly tells you to in their message.** Even if work is complete, local testing passes, or the code is ready — wait for explicit instruction to deploy.
- Never run `git push`, trigger Vercel deployments, or create PRs unless the user explicitly asks in that message.
- Before EVERY `git push`, run the `pre-push-reviewer` subagent (`.claude/agents/pre-push-reviewer.md`)
  and show the user its verdict. On DO NOT PUSH, stop and report; push only if the user then says to anyway.
- Never expose `SUPABASE_SERVICE_ROLE_KEY` in client code.
- Never store Supabase session access tokens in localStorage or sessionStorage.
- Never block lead submission on CRM push failure. Save to DB first.
- Plot status is exactly: `available`, `booked`, `sold`, `blocked`, `negotiation`.
- Status colors are locked:
  - available: `#22c55e`
  - booked: `#ef4444`
  - sold: `#7f1d1d`
  - blocked: `#9ca3af`
  - negotiation: `#f59e0b`
- All `/admin/*` routes must stay protected by `web/proxy.ts` if present. Do not recreate deprecated `middleware.ts` patterns.
- No Shadcn/Radix/MUI/component libraries.
- No Three.js, WebGL, R3F, Framer Motion, or canvas animation.
- Admin pages are utility tools: no GSAP, no Lenis, performance over aesthetics.
- File uploads must use signed upload URLs and direct browser-to-Supabase upload.

Security Invariants (read before touching auth, RLS, uploads, or public forms)
- RLS authz is keyed on `private.is_admin()` (SECURITY DEFINER, in the non-PostgREST
  `private` schema). Admin-write policies are `<table>_admin_all FOR ALL TO authenticated
  USING (private.is_admin()) WITH CHECK (private.is_admin())`. NEVER write `USING (true)`
  for the `authenticated` role — Supabase can mint authenticated sessions for non-admins.
- "authenticated" != "admin". Every admin gate (`proxy.ts` guardAdmin, admin layout, admin
  API routes such as `upload-url`) must verify membership in `public.admins` (is_active),
  not merely that a user exists.
- Admin provisioning is MANUAL (the auto-admin `on_auth_user_created` trigger was removed).
  To add an admin: create the auth user, then `insert into public.admins (id, email,
  is_active) select id, email, true from auth.users where email = '…'`.
- Public signups must stay DISABLED in Supabase Auth; phone OTP was removed. The only
  authenticated users are admins.
- Plot ownership (`landlords` / `plot_landlords`) is INTERNAL admin metadata: RLS has NO
  anon SELECT policy — never add one, and never render ownership on public pages. Admin-only
  surfaces: /admin/view (Site View) and the PlotForm Ownership section.
- Public lead/booking writes go ONLY through the service-role API routes, which call
  `guardSubmission()` (`lib/abuse-guard.ts` → `check_submission_quota`): per-IP(HMAC)/
  device-fingerprint/phone limits + distinct-number spam check + Cloudflare Turnstile.
  There is NO anon INSERT policy on `callback_leads` / `site_visit_bookings` — never re-add one.
- Admin 2FA: email OTP enforced AT SIGN-IN (no TOTP/AAL2, no `/admin/security` or `/admin/mfa`
  pages). `/admin/login` is two-step: step 1 validates the password on an EPHEMERAL
  (`persistSession:false`) supabase-js client so NO auth cookie is written, then sends a 6-digit
  code via `signInWithOtp({email, options:{shouldCreateUser:false}})`; step 2 calls
  `verifyOtp({type:'email'})`, which is the ONLY thing that mints the real cookie session. So the
  OTP is a genuine gate — do NOT call `signInWithPassword` on the cookie/browser client at login or
  the second factor becomes cosmetic. Requires the Supabase "Magic Link" email template to include
  `{{ .Token }}` (otherwise only a magic link, no typeable code, is delivered).
  - Per-admin OTP bypass: `public.admins.otp_bypass boolean not null default false`. When true the
    OTP screen is a PLACEHOLDER — any code (the field accepts anything) logs the admin in via a plain
    `signInWithPassword`, no email is sent. Step 1 reads this flag from the admin's own row (RLS
    `admins_self_select`, `auth.uid()=id`). Default false ⇒ every NEWLY created admin needs a real
    email OTP. Currently only `rahul@dev` has it true (super-user). This is an INTENTIONAL, owner-
    requested convenience — it reduces that one account to password-only; do not "fix" it.
  - Forgot password: `/admin/forgot-password` (3 steps: email → recovery OTP → new password) via
    `resetPasswordForEmail` + `verifyOtp({type:'recovery'})` + `updateUser`. OTP is required for ALL
    admins INCLUDING `rahul@dev` — skipping it on a password RESET would let anyone with the email
    take over the account (the login bypass is safe only because it still needs the password). Needs
    the Supabase "Reset Password" email template to include `{{ .Token }}`. proxy.ts lists
    forgot-password in `isPublicAuthPage` so it's reachable without a session.
  - NOTE: email-OTP-as-2FA here is a UI-level gate. Supabase has no email MFA factor type, so it is
    NOT enforced at RLS/AAL like TOTP was — anyone with a valid password could in principle call the
    auth API directly and skip the OTP. Acceptable for this trusted-admin tool; revisit (TOTP/AAL2)
    if a stronger guarantee is ever needed.
c- `/api/map/esri-tiles` is host-allowlisted (`ibasemaps-api.arcgis.com` only). Do not relax
  to arbitrary hosts — that reintroduces SSRF + ESRI key leakage.
- Security headers / CSP live in `next.config.ts` (prod only). New external origins must be
  added to the CSP connect/img/script/frame lists or they will be blocked.

Performance Rules
- Do not add `export const dynamic = 'force-dynamic'` to public pages unless the page truly must be dynamic.
- On param'd routes (`[company]/...`), `export const revalidate` alone is SILENTLY IGNORED —
  without a `generateStaticParams()` (empty `return []` is enough) the route renders dynamically
  on every request. Every public page must have BOTH. Verify with `pnpm build`: public routes
  must show `●`, never `ƒ`.
- Public photos (heroes, galleries, tiles) go through `next/image` (fill + sizes + quality≤75) so
  Vercel serves resized AVIF/WebP. Exceptions: SitePlanViewer's plan image (coordinate-sensitive,
  loaded raw + preloaded via `<link rel=preload>` in plan/page.tsx) and imperative MapLibre marker
  DOM (ProjectPin).
- Public cacheable Server Components should use `createStaticClient()` from `web/lib/supabase/server.ts`.
- Avoid reading `searchParams` in public Server Components; use client-side `useSearchParams()` inside Suspense.
- Keep heavy client libraries dynamically imported with `ssr: false` where already established.
- Keep Maptiler/Supabase preconnect hints if present.
- Run `pnpm build` after public route changes when possible and confirm route behavior has not regressed.

Token / Context Discipline
- Query Supabase narrowly. Prefer targeted `execute_sql` queries over `list_tables(verbose: true)` unless full schema is genuinely needed.
- Read targeted file sections with `rg`, `Select-String`, or line-focused commands before opening full large files.
- Avoid full build logs unless needed. Summarize errors and inspect only the relevant log section.
- Do not reread this entire file when a narrow section or local source file is enough.

Polygon Coordinates (non-obvious — read carefully)
- DB stores `plots.polygon_coordinates` as JSONB `[[x, y], ...]`.
- `x` = pixels from the left edge of the site plan image (correct as-is for SVG).
- `y` = Leaflet lat value, where lat=0 is the IMAGE BOTTOM and lat=imageH is the IMAGE TOP.
  This is the OPPOSITE of SVG/CSS where y=0 is the top.
- When rendering in SVG or canvas: `y_svg = imageH - y_db`. Do not use y_db directly.
- Admin Leaflet editor (CRS.Simple, bounds [[0,0],[imageH,imageW]]): use `web/lib/leaflet-coords.ts`.
- The public plan viewer must flip y in `normalizePolygon` — see `SitePlanViewer.tsx`.

Known Gotchas
- Plan viewer 3D hit-test: the innermost rotate div in `SitePlanViewer.tsx` (the one with
  `rotateX(pitch)`) must stay FLAT — do NOT add `transformStyle: 'preserve-3d'` to it. The
  img + polygon SVG are coplanar; with preserve-3d Chrome keeps each polygon as a separate
  3D layer and native hit-testing fails on the receding (top) half of the tilt, making
  top-half plots unclickable. Only the outer/scale divs keep preserve-3d (to carry the
  viewport `perspective` onto the tilt). Plot picking (`plotIdAtPoint`) uses
  `document.elementFromPoint()` as the primary hit-test (the browser's own projection, like
  the MapLibre map view — correct at every tilt because the plane is flat), with a manual
  `planMatrix` un-projection + point-in-polygon as a fallback. Do NOT go back to reading
  `e.target` at pointerdown: `setPointerCapture` is taken on the viewport in the same handler.
- Plan viewer pointer capture: the viewport pan handler calls `setPointerCapture`, which
  can swallow clicks on FilterBar controls and the popup. Those overlays must call
  `e.stopPropagation()` on `onPointerDown`. Plot polygons do the OPPOSITE — they must NOT
  stop pointerdown propagation, because the viewport handler needs the event to run the
  hit-test and set up tap/pan. Selection happens at the viewport level, not on the polygon.
- Landmark route double-pin: `LandmarkRoute.tsx` draws only route lines + midpoint distance
  badges. Do NOT add destination/landmark markers there — `MaplibreMap.tsx` already places
  landmark pins (company-wide `landmarks` prop) and project pins. Adding one in the route
  component creates a duplicate.
- Landmark pin hover: never apply `transform` or `translateY` to the MapLibre marker
  wrapper element — it shifts the geo-anchor. Animate only an inner child element,
  same pattern as `.project-pin` inside `.project-pin-wrapper` in `project-pin.css`.
  Also never set `position` on the marker root classes: same specificity as maplibre's
  `.maplibregl-marker { position:absolute }`, so bundle order decides and every pin can
  fall into layout flow (full-width, wrong place). The marker root is already a
  containing block for absolute children (`.pin-card` relies on this).
- GSAP/Lenis isolation: GSAP + Lenis are loaded only on routes with animations (landing, project
  landing). Non-animated routes (/book, /plan, /plot, /documents) are Server Components that don't
  pay the animation bundle cost. AnimationsProvider wraps animation-heavy routes.
- Component memoization: FilterBar, PlotPopup, Gallery are wrapped in React.memo() to prevent
  unnecessary re-renders when parent state (zoom/pan/hover) updates. Prop identity matters.
- Mobile viewport heights: Use literal `100dvh` (dynamic viewport — no mobile nav-bar overlap) for
  full-screen shells. On desktop `100dvh` == `100vh`, so it changes nothing there. Do NOT route these
  heights through a CSS variable (e.g. `var(--app-height)`): full-screen containers whose visible
  content is all `position:absolute; inset:0` (NavaLandingClient, BrochureSection) collapse to 0px —
  blank screen — if the variable ever fails to resolve (stale dev CSS, load order). A literal value
  can't fail this way. Inline styles can't carry a `100vh` fallback declaration; where a real `<style>`
  block exists (e.g. book/page `.shell`) use the dual declaration `min-height:100vh; min-height:100dvh;`.
- Do NOT run `pnpm build` while the dev server is running — `next build` overwrites the same `.next/`
  the dev server serves from, corrupting its chunks/CSS (stale styles → blank/broken pages). Stop the
  dev server first, or use `.\node_modules\.bin\tsc.CMD --noEmit` to type-check without touching `.next`.
- Mobile-first responsive strategy: Use inline `isMobile = window.innerWidth < 768` checks in components
  that need conditional rendering. Hide heavy content (xsquaredLogo, navigation text) on mobile; keep
  critical actions visible (buttons, links). FilterBar and SitePlanViewer have examples.
- Mobile grid layouts: Specs grids should be 1 column on mobile (`grid-cols-1 sm:grid-cols-2...`), not 2+,
  to ensure readability. Examples: plot detail specs, site dimension grids.
- Full-screen overlays on public pages MUST portal to `document.body`. PlotDetailView's tab content
  has a CSS `animation` (transform) which becomes the containing block, so a `position:fixed` overlay
  nested inside it is clipped to that column, not the viewport. See `plot/PdfViewer.tsx`
  (`createPortal`). Same trap applies inside any GSAP/animated container.
- Plot document viewing: `plot-docs` is a PRIVATE bucket. Public viewing goes through
  `/api/plot-docs/[id]` (service role signs a 300s URL, gated on the project being published) — do
  NOT add an anon storage read policy. `PdfViewer.tsx` renders pages with pdf.js (react-pdf) so
  mobile scrolling works and the signed URL is never shown; a bare `<iframe src=pdf>` won't scroll
  multi-page PDFs on iOS.
- BookSFT landing (`components/marketing/landing`): pointer-parallax and scroll tweens must target
  DIFFERENT wrappers (they fight → jitter); animate the logo tiles as separate HTML layers (no SVG
  filters while scrolling); the hero's zooming plot overlay is re-anchored to the logo's square every
  frame. Element resets in marketing.css live in `:where()` — `.mk a`/`.mk p` outrank `.mk-btn--solid`
  etc. and silently override button colours and section spacing. Never animate the Archivo `--wdth`
  axis or `scale` on wrapping text, and never let GSAP tween an element that CSS positions with a
  transform (use flex/inset centring) — both make text sit differently mid-scroll than at rest.
  Pinned scenes end with `hold()` (⅓-screen still) and register in `rests`; Landing's catcher eases
  fast wheel swipes to a stop inside that hold (touch gets the hold only). The catch must RELEASE
  ≤300 ms after it settles even while wheel events keep streaming (+1.2 s safety) — waiting for
  wheel silence locks continuous scrolling and trackpad momentum tails.
  A pinned scene's opening content must reveal on its OWN entering trigger (`top 75%`→`top 5%`),
  never at the pinned timeline's start — otherwise the section scrolls in blank (dead black/grey
  screens). Phone pins are sized `100lvh` (not svh): when mobile browser bars collapse an svh pin
  leaves a white strip; bottom-anchored phone items add `100lvh - 100dvh` to stay above the bars.
- Pannellum (`plot/Tour360.tsx`): the npm build is a plain browser script that only sets
  `window.pannellum` and exports NOTHING — `(await import('pannellum')).viewer` is undefined (this
  silently broke every 360 tour). Import for side effects, then read `window.pannellum`. Keep
  panoramas ≤ 4096 px wide: many phones cap WebGL textures at 4096 and refuse larger images.
- Pricing MATH lives only in `lib/pricing.ts` (used by PlotForm, BulkEditModal, PlotPricing; pinned by
  `lib/pricing.test.ts`). Never re-inline a copy of the formula in a component.
- Pricing convention (`PlotPricing.tsx` is the ONLY live pricing component — via PlotDetailView
  and PlotPricingLive): `cost_per_sqft` is the BASE rate EXCLUDING premiums, base = rate × area,
  and `total_price` is the ALL-IN total (base + every `plot_charges` row). Facing/corner/park
  premiums must be itemised as `per_sqft` charges, never folded into the rate — the panel shows
  buyers what each premium costs and why. (A dead `PricingBreakdown.tsx` encoding the OPPOSITE
  formula — total_price as base — was deleted; don't reintroduce that shape.)
- `percentage` charges compute on base only (rate × area), NOT base + other charges. A stamp-
  duty/registration line levied on base+premium must therefore be stored as `flat` with the exact
  rupee amount and the rate named in the label — see Harihara P1A. Re-derive it if area/rate change.

Multi-Tenant (READ before touching routing, proxy, RLS, or SEO)
- The app is MULTI-TENANT: one `companies` row per client, served at
  `{slug}.xploresft.com` (the slug IS the subdomain). Public URLs never contain
  the company — `proxy.ts` reads the Host, resolves the company slug via
  `lib/tenant.ts` `companySlugFromHost()`, and REWRITES every public path into
  the internal `app/(public)/[company]/...` tree (e.g. `nava.xploresft.com/foo/plan`
  → `/nava/foo/plan`). All in-app links are host-relative and unprefixed.
- Unknown/apex/preview/localhost hosts fall back to `DEFAULT_COMPANY_SLUG` (nava).
  `{slug}.localhost:3000` works in dev without DNS.
- ADMIN HOSTS (`adminScopeFromHost` in lib/tenant.ts): `admin.booksft.*` = PLATFORM
  super-admin dashboard (Overview/Companies/BookSFT Leads); `{slug}.admin.*` = that
  company's admin (covered by the one-time Vercel wildcard `*.admin.xploresft.com` —
  the `admin.{slug}.*` form is parsed too but needs an explicit per-slug Vercel
  domain, so don't rely on it). proxy.ts guardAdmin redirects a company admin on
  the wrong host to their own host; ADMIN HOST SWITCH LOSES THE SESSION: Supabase
  auth cookies are host-only, so a session minted on `localhost`/platform host is
  invisible on `{slug}.admin.*`. `/admin/login` therefore relocates a company admin
  to `adminHostForSlug()` (lib/tenant.ts) BEFORE step 2 mints the cookie (ephemeral
  step-1 client, `?relocated=1` notice); guardAdmin's wrong-host redirect targets that
  host's /admin/login, never /admin/projects. Also the login page's ephemeral client
  must pass `db:{schema:V1_SCHEMA}` — `admins` lives in `archive`, not `public`.
  On a tenant host every admin list query must
  ALSO filter by the host company (`getAdminScope()` in lib/admin-scope.ts) because
  a super's RLS sees all companies. Bare `localhost:3000/admin` = platform scope.
- Wildcard DNS `*.xploresft.com` → this Vercel project makes new subdomains work
  with ZERO infra per company: creating a `companies` row = the site is live.
  Env: `NEXT_PUBLIC_TENANT_ROOT_DOMAIN`, `NEXT_PUBLIC_DEFAULT_COMPANY_SLUG`.
- Every public query MUST filter by `company_id` (or join through projects). RLS
  is company-scoped: `private.admin_has_company_access()` /
  `admin_can_access_project()` / `admin_can_access_plot()`. An admin with
  `admins.company_id = NULL` is a PLATFORM SUPER-ADMIN (sees/creates all companies;
  currently `rahul@dev`). Company admins get their own company only.
- Per-tenant SEO: `tenantSeoFor(company)` in `lib/seo/site.ts` derives brand,
  location, keywords, canonical origin from the company row (the old NAVA
  `BRAND` const is a fallback only). `buildMetadata(tenant, …)`.
- OG images are served by `app/api/og/route.tsx` (`/api/og?c=slug&p=project`), NOT
  the file-convention `opengraph-image.tsx` — the latter breaks under the proxy
  rewrite (Next builds its URL from the internal `/[company]` path → double-prefix).
- Legacy `/project/{slug}...` URLs 301 to `/{slug}...` in `proxy.ts`.
- `companies_slug_reserved` (DB CHECK) and `RESERVED_COMPANY_SLUGS` /
  `RESERVED_PROJECT_SLUGS` (`lib/tenant.ts`) must stay in sync — the former guards
  subdomains, the latter guards first-path-segment project slugs (`map`, `book`, …).
- `company_settings` (singleton) is DEPRECATED, superseded by `companies`; kept for
  now, drop in a later cleanup migration.

Subscription / Billing (SaaS — sales-led, manual billing, Razorpay-ready)
- Each company has one `company_subscriptions` row (status trialing/active/past_due/
  suspended/canceled, plan, current_period_end, billing_email, gstin, razorpay_* placeholders).
  Billing is NOT on `companies` (that's anon-readable) — this table is super-write /
  own-company-read only. Only the platform super-admin changes status/plan (a company
  admin must not be able to un-suspend themselves).
- Public gate: `public.company_is_active(uuid)` (SECURITY DEFINER, anon-executable so the
  gate works without exposing billing; returns bool, missing row ⇒ active). The `[company]`
  layout AND the `/book` page (separate route group!) render `<PausedSite>` instead of the
  site when false; sitemap skips paused tenants. `lib/company.ts` `isCompanyActive()` is
  FAIL-OPEN — a transient error must never dark a paying tenant.
- Admin banner: `app/(admin)/admin/layout.tsx` shows a billing notice to a company admin
  when their status is past_due/suspended/trialing.
- Provisioning is sales-led via `/api/admin/companies/provision` (super-admin only): creates
  company + active subscription + (optional) the first admin auth user; the new admin sets
  their password through the EXISTING `/admin/forgot-password` flow (no invite-redirect page).
  Billing is MANUAL — the super sets status on the Companies page after invoicing.

Storage tenant isolation (read before touching uploads)
- Every upload is namespaced under `{companyId}/…`. `FileUpload` prepends it; direct
  uploaders (`SitePlanGeoTagModal`, `LandmarkManager`, `BulkEditModal`) build the prefix themselves. The
  `/api/storage/upload-url` route ENFORCES that a non-super admin's `path` starts with their
  own `company_id/` — so a tenant can't overwrite another tenant's files even by guessing a
  project id. Supers (company_id null) are unrestricted. Every uploader must pass `companyId`.
  Pre-multi-tenant NAVA files live at old un-prefixed paths (still served by their stored URLs).

Workspace (Operator Dashboard add-on, `/admin/workspace`)
- Self-contained: `web/app/(workspace)`, `web/components/operator`, `web/lib/operator`,
  `web/app/api/operator`, `web/types/operator.ts`. It is in its OWN route group, so it does not
  inherit `(admin)/admin/layout.tsx`; its styles are scoped to `.ca-shell` / `.op-root`. The only
  hooks into the rest of the app are the `workspace` prop on `AdminSidebar` and
  `workspaceEnabled()` in the admin layout.
- It reads the `public` schema (`op_*` tables), NOT `archive`. Use the clients in
  `lib/operator/supabase/*`; never point `lib/supabase/*` (pinned to `archive`) at op_* tables.
  Both export `createBrowserClient`/`createServerClient`, so ESLint (`import/no-restricted-paths` in
  eslint.config.mjs) blocks the wrong one in each direction, relative paths included. Keep the
  `WORKSPACE` glob list there in step with the Workspace folders.
- Access is decided by `public.members` (same auth user id as `archive.admins`) and
  `public.company_subscriptions.operator_enabled`; row-level security does the enforcing. A login
  with no active `members` row gets a 404 and no sidebar link.
- The schema is `supabase/migrations/20261105*_operator_*.sql` + `20261110000001_*`. Until those
  are applied to a database, the link stays hidden and `/admin/workspace` is a 404.
- Money and occupancy maths are pinned by `lib/operator/__golden__` (`pnpm test`). Do not change
  a calculation without the golden file changing on purpose.
- The Workspace scroller is an inner div and the filter bar is sticky inside it: on navigation Next scrolls the new
  page's first node to the scroller top, i.e. UNDER the bar. `.op-page { scroll-margin-top }` (any value taller than
  the bar) keeps headings visible, and `Tabs` uses `scroll={false}` so a tab click below the fold does not jump. Keep both.
- The filter bar shows ONLY the controls a screen's view reads (`filterControlsFor` in lib/operator/filters.ts,
  keyed by path + ?tab). When a service starts/stops reading a filter, update it and filter-controls.test.ts.
- Agreement `price_per_ws` is per BILLING PERIOD (monthlyValue divides a quarterly price by 3); the form
  label follows the cycle and new agreements default to monthly — no cycle ⇒ revenue "not available".
  Every lock-in end (landlord AND client) goes through `lockinEndFrom` (month-end clamped); never `addMonths`.
  `filterLine` takes the screen's `filterControlsFor` set so exports never print filters the screen ignores.
  Excel import: `splitImportable(rows, stage, snapshot)` blocks rows that match an agreement already in the data
  (same client/stage/start + same seats on the floor) — re-importing a sheet after fixing its bad rows must never
  double the rows that went in the first time. `validateImport` itself is golden-pinned; add such checks to the gate.
- ONE SOURCE OF TRUTH per figure. Rent, lease start and lock-in live ONLY on the landlord lease
  (`headLease`/`buildingLockin` in domain/finance.ts: end = lease start + lock-in months via
  `addMonthsClamped`); billable seats ONLY on the floors (`buildingStats().rent`); target revenue =
  floors' billable seats × building target price. The building form shows these READ-ONLY and clears
  the retired building copies (handover_rent, current_rent, total_seats, lockin_end, lockin_status,
  avg_price, current_revenue) on save. Never reintroduce building-level inputs or finance fallbacks for
  them — the typed copies disagreed with the lease/floors and skewed the P&L and targets. The document
  scanner offers lease terms/seats as INFORMATION (`note()`), never as building fields. (Dev branch has
  two orphan columns op_buildings.lease_start/lockin_months from a reverted design — safe to drop.)

Current Public Routes (per company; company = the subdomain, invisible in the path)
- `/` company landing.
- `/map` public MapLibre map.
- `/[project]` project landing.
- `/[project]/plan` dedicated image-based site-plan viewer.
- `/[project]/plot/[identifier]` plot detail.
- `/[project]/documents` project documents.
- `/book?project=[project]` booking flow.

Supabase Patterns
- v1 tables live in the `archive` schema; `public` is v2's and has its OWN, different `companies`/`admins`
  rows. EVERY v1 client (incl. ad-hoc `createServerClient` in proxy.ts) passes `db:{schema:V1_SCHEMA}`, and
  Realtime `postgres_changes` must use `schema: V1_SCHEMA` — `'public'` silently subscribes to nothing.
- Public cacheable reads: `createStaticClient()`.
- Auth-aware server reads/API routes: `createServerClient()`.
- Client components/admin CRUD: `createBrowserClient()`.
- Realtime plot status updates: subscribe to `plots` scoped by `project_id`.
- Do not write raw SQL in React components.

Site Plan Viewer Notes
- The viewer's coordinate box uses the image's NATURAL dimensions (measured onLoad), NOT
  the stored `site_plan_width/height` — stored dims can drift from a replaced file. Stored
  dims remain the polygon/leaflet/map coordinate space.
- Rest view is FILL/cover, flat (`pitch:0`): the render covers the window, green field
  (`#0B7044` radial) never shows at rest. Opens with a fit→cover intro zoom (1.8s, skipped
  for prefers-reduced-motion). Wheel/pinch may PEEK below cover (down to 0.6×fit) but the
  view springs back to cover on release (`snapToCover`); the +/- buttons floor at cover.
- Plot polygons render as `roundedPolygonPath()` <path>s (quadratic-rounded corners), not
  raw <polygon>s.
- Keep panning bounded to the image; do not use MapLibre for this viewer.

Map view (per project) — ONE image + cutout
- ONE artwork: `site_plan_image_url`. The geo-map overlay optionally uses
  `map_overlay_image_url` — a SAME-DIMENSIONS transparent-PNG cutout of that same image,
  produced by the brush cutout tool (Pin to Map → Edit Image, `ImageCutoutEditor.tsx`:
  Remove/Keep brushes, undo, exports via destination-out). Same dims ⇒ same polygon space;
  never introduce a differently-sized map image. Pin to Map (`SitePlanGeoTagModal`) is the
  SINGLE editor for the site plan AND decorators: geo-anchored multi-item canvas (items
  re-project on map 'move'; geo bounds are the source of truth, screen rects derived),
  click-to-select, Edit Image / Delete / rotation act on the selection, Confirm saves the
  site plan to projects.geo_bounds and every decorator to map_decorators.geo_bounds.
  There is NO separate decorator manager UI (MapDecoratorManager was deleted).
- `SitePlanLayer` raster opacity is ZOOM-INTERPOLATED: 14.4→0, 16.4→full (layer mounts at
  zoom≥14, so it never pops). Pin-click entry eases to zoom 16.6 so the render dissolves in;
  zooming out fades it to 0. Landmark route line ('landmark-route-line') must stay ABOVE the
  plan/plot layers — SitePlanLayer inserts its layers with `beforeRoute()`.
- Landmark routing (`LandmarkRoute.tsx`): OSRM demo server, dashed straight-line fallback on
  failure, `onRoutes` → camera fits ALL routes. Landmarks are COMPANY-wide (`landmarks.company_id`;
  the old `project_id` column is dropped). No project selected → routes
  to every project; project selected → single route. ALL routes live in ONE geojson source under
  the fixed layer id 'landmark-route-line' (+ '-dash' twin directly above it) because
  SitePlanLayer.beforeRoute() anchors to that exact id — never switch to per-destination layer ids.
  `router.project-osrm.org` must stay in the CSP connect-src (next.config.ts) or prod routing
  silently dies.
- Pinning-tool opacity slider is a TRANSIENT alignment aid only (not persisted).
- `map_view_enabled` (default true) gates ONLY the on-map plot overlay; the site-plan viewer
  is ALWAYS available. Add `map_view_enabled` to any new `MapProject` query.

Storage uploads — cache-busting (invariant)
- Any upload that REUSES a fixed storage path (site-plan.jpg, hero.jpg, tour.jpg, logos,
  map-overlay.png, …) MUST store a cache-busted URL (`url + '?v=' + Date.now()`): replacing
  the file keeps the same URL and stale browser/CDN caches keep serving the OLD image (this
  caused mismatched "stretched" site plans). ProjectForm/PlotForm/CompanyForm/ImageCutoutEditor
  all do this — new uploaders must too. Timestamped/UUID paths don't need it.

MapLibre Usage
- Use MapLibre only for geographic/public map surfaces.
- Keep `maplibre-gl` imports inside client-only map components.
- Use Maptiler style URLs with `NEXT_PUBLIC_MAPTILER_KEY`.

Useful Files
- `web/components/site-plan/SitePlanViewer.tsx`
- `web/components/site-plan/FilterBar.tsx`
- `web/components/site-plan/PlotPopup.tsx`
- `web/components/site-plan/admin/PolygonEditor.tsx`
- `web/lib/leaflet-coords.ts`
- `web/components/map/MaplibreMap.tsx`
- `web/components/map/SitePlanLayer.tsx`
- `web/components/map/project-pin.css`
- `web/lib/supabase/server.ts`
- `web/types/database.ts`

Verification
- CI (`.github/workflows/ci.yml`) runs on every push: frozen install, `pnpm typecheck`, `pnpm lint`
  (0 errors required; React-Compiler advisories are warnings), `pnpm test`, `pnpm audit --audit-level high`,
  and a placeholder-env `pnpm build`. Run the same locally before pushing.
- Route/proxy tests mock Supabase with `lib/test/fake-supabase.ts` (records call ORDER). Security-critical
  behaviour (admin gate, DB-before-CRM, upload prefix isolation, wipe guard) is pinned there — keep it green.
- `instrumentation.ts` logs missing env vars at boot (`lib/env-check.ts`); `/api/health` is the uptime probe
  (up/down only — never add config or error detail to it). Document new env vars in `web/.env.example`.
- The maplibre-gl advisory is ignored in `pnpm-workspace.yaml` ONLY because no `setHTML` popups exist;
  CI enforces that. Upgrade maplibre-gl to >=6.4.1 before adding any HTML popup.
- Do NOT add `"packageManager"` to web/package.json: pnpm 12 then writes a TWO-document lockfile
  (a pnpm self-pin doc + the real one) that Vercel's installer may not read. The pnpm version is
  pinned in `.github/workflows/ci.yml` (`pnpm/action-setup` `version:`) instead.
- Prefer `pnpm.cmd build` on Windows if PowerShell blocks `pnpm.ps1`.
- If build fails on Google Fonts/network, run `.\node_modules\.bin\tsc.CMD --noEmit` for TypeScript verification.
- When starting dev server on Windows, check existing listeners first. Do not kill running servers unless the user asks.

Monthly Activity Tracker (cross-project log)
- `C:\Users\XploreSFT\Projects\monthly_activity_tracker.md` logs one line per completed activity across all projects.
- Update it ONLY after a full activity/feature is completed and verified — not every chat, never mid-task.
- Read the current month section first, then merge: append `[Xplore-PDIM] short title` to today's day line under the right week (create month/week/day headings if missing — format is shown in the file). Update or replace an existing entry rather than duplicating it.
- Titles only — a few words, no explanations.

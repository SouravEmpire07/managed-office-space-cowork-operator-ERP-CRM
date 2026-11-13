# PDIM Xplore

**One app that gives every real-estate company its own property website, an admin dashboard to run it, and (optionally) a Workspace for managing office space.**

Built by Xplore SFT. The first customer is **NAVA by Xsquared**.

---

## What is inside, in plain words

| Part | Who uses it | What it does |
|---|---|---|
| **Public property site** | Home buyers | Browse a company's projects on a map, open a project's site plan, tap any plot to see its size, price and status, view documents and 360° tours, and book a site visit or ask for a callback. |
| **Admin dashboard** | The company's staff | Add projects and plots, draw plot outlines on the site plan, pin the plan on the map, set prices, upload photos and documents, and see every lead and booking. |
| **Workspace (Operator Dashboard)** | Companies that run managed offices | Buildings, floors, clients, agreements, landlord leases, costs, occupancy, revenue against target, finance reports, PDF/Excel exports, Excel import and data-quality checks. Switched on per company. |
| **Platform admin** | Xplore SFT | Create companies, manage their subscriptions, and see BookSFT sales leads. |
| **BookSFT landing page** | Prospective customers | The marketing page for the product itself, at `booksft.xploresft.com` (`booksft.localhost:3000` on your computer). |

### One app, many companies

Every company gets its own web address, and they all run on the same code:

```
nava.xploresft.com            → NAVA's public property site
nava.admin.xploresft.com      → NAVA's admin dashboard
admin.booksft.xploresft.com   → Xplore SFT's platform admin
```

Creating a company in the platform admin is all it takes: its site is live straight away at its own address. Each company sees only its own data. For company admins the database itself enforces this (row-level security). Public pages always filter by company.

---

## Plot status colours

These colours are fixed everywhere in the app:

| Status | Colour |
|---|---|
| Available | 🟩 `#22c55e` |
| Booked | 🟥 `#ef4444` |
| Sold | 🟫 `#7f1d1d` |
| Blocked | ⬜ `#9ca3af` |
| Negotiation | 🟧 `#f59e0b` |

---

## The Workspace (Operator Dashboard), explained simply

The Workspace is for a company that rents big office buildings from landlords and rents the desks out to its own clients. It answers: *how full are we, what are we earning, what are we paying, and what is coming up?*

| Screen | What you see |
|---|---|
| **Overview** | Occupancy and money across all buildings at a glance. |
| **Buildings and floors** | Each building, its floors and billable seats, its landlord lease(s), operating costs and documents. Upload a lease PDF and the app reads key details out of it for you. |
| **Clients** | Each client's revenue against target, who manages them, and where they sit. |
| **Agreements** | Every client agreement, from prospect to signed, with seats placed on floors and extra charges such as parking. |
| **Finance** | Profit and loss, unit economics, deposits and brokerage, and a 12-month forecast. |
| **Reports and exports** | Building financials, occupancy and pipeline, as PDF or Excel. |
| **Lease tracker** | Upcoming lock-in ends, notice deadlines, escalations and renewals. |
| **Excel import** | Upload a client sheet. Every row is checked and shown before anything is saved. |
| **Data quality** | A list of missing or inconsistent data, with what to fix. |

A few rules keep the numbers honest:

- **Each figure lives in exactly one place.** Rent and lock-in come only from the landlord lease. Billable seats come only from the floors. Target revenue = billable seats × the building's target price.
- **Unknown is shown as "Not available", never as ₹0.** A missing price never quietly becomes zero revenue.
- **The filter bar shows only the filters a screen actually uses.** Exports carry the same filters as the screen.
- **The money and occupancy maths is pinned by "golden" tests** (`web/lib/operator/__golden__`). Any change to a calculation shows up as a test failure and has to be made on purpose.

---

## Tech stack

| Area | What we use |
|---|---|
| Web app | Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS v4 |
| Database, login, file storage | Supabase (PostgreSQL with row-level security, Auth, Storage, Realtime) |
| Public map | MapLibre GL with MapTiler tiles |
| Site plan viewer | Custom image viewer with stored pixel coordinates |
| Admin plot drawing | Leaflet (image coordinates) |
| 360° tours | Pannellum |
| Animations (public pages only) | GSAP + Lenis |
| Exports | jsPDF (PDF) and SheetJS (Excel) |
| Tests | Vitest |
| Hosting | Vercel |
| Package manager | pnpm 12 |

---

## Folder map

```
.
├── web/                    The Next.js app (everything runs from here)
│   ├── app/
│   │   ├── (public)/       Public property sites, per company
│   │   ├── (booking)/      Site-visit booking flow
│   │   ├── (admin)/        Company admin dashboard + platform admin
│   │   ├── (workspace)/    Workspace / Operator Dashboard
│   │   ├── (marketing)/    BookSFT landing page
│   │   └── api/            Server routes (leads, bookings, uploads, health…)
│   ├── components/         UI pieces, grouped by feature
│   ├── lib/                Logic: Supabase clients, pricing, tenants, SEO…
│   │   └── operator/       All Workspace logic, maths and its tests
│   ├── proxy.ts            Works out the company from the web address and protects /admin
│   └── .env.example        The list of settings the app needs
├── supabase/migrations/    Database changes (mostly the Workspace tables)
├── docs/                   Design notes, database schema, API design
├── .github/workflows/      Automatic checks on every push (CI)
└── CLAUDE.md               Detailed rules and gotchas for developers
```

---

## Run it on your computer

**You need:** Node.js 22, pnpm 12, and access to a Supabase project.

```bash
# 1. Install
cd web
pnpm install

# 2. Add your settings
cp .env.example .env.local
#    then fill in at least the three Supabase values

# 3. Start
pnpm dev
```

Then open:

| Address | What it shows |
|---|---|
| `http://localhost:3000` | The default company's public site |
| `http://nava.localhost:3000` | A specific company's public site (use any company's short name) |
| `http://nava.admin.localhost:3000/admin` | That company's admin dashboard |
| `http://localhost:3000/admin` | Platform admin |
| `http://<company>.admin.localhost:3000/admin/workspace` | The Workspace, if it is switched on for that company |

`*.localhost` addresses work without any extra setup.

**On Windows:** if PowerShell blocks `pnpm`, use `pnpm.cmd` instead.

### Settings (environment variables)

All of them are listed, with comments, in [`web/.env.example`](web/.env.example). The short version:

- **Required:** `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`.
- **Needed in production:** Cloudflare Turnstile keys (spam protection), `ABUSE_HASH_SECRET`, `CRON_SECRET`, Resend (emails), and the MapTiler key.
- **Optional:** the Xbot CRM pair (set both or neither), the ESRI satellite tiles key, and the SEO and contact details.

When the app starts it logs any setting that is missing. Never commit real values.

---

## Checks before you push

GitHub runs these checks automatically on every push. Run them yourself first:

```bash
cd web
pnpm typecheck                        # TypeScript has no errors
pnpm lint                             # 0 errors required (warnings are allowed)
pnpm test                             # all tests pass, including the golden money tests
pnpm audit --prod --audit-level high  # no serious security advisories in dependencies
pnpm build                            # production build succeeds
```

Two things to watch:

- **Don't run `pnpm build` while `pnpm dev` is running.** Both use the same `.next` folder, and the dev server breaks. Use `pnpm typecheck` instead, or stop the dev server first.
- **Public pages must build as static (`●`), never dynamic (`ƒ`).** Check the route list at the end of `pnpm build`.

---

## Deploying

The app is hosted on **Vercel**:

- Set the same settings as in `web/.env.example` in the Vercel project.
- A wildcard domain (`*.xploresft.com`) points at the project, so new companies need no extra setup.
- `/api/health` is the uptime check. It only answers "up" or "down".
- Workspace database changes live in `supabase/migrations/`. Apply them to a database before switching the Workspace on for a company there.

---

## Security, in short

- **Only admins can log in.** Public sign-ups are off. Admin login uses a password plus a one-time code sent by email.
- **Row-level security in the database** keeps each company's data separate.
- **The secret service key stays on the server.** It is never sent to the browser.
- **Public forms are protected against spam:** a CAPTCHA plus limits per IP address, device and phone number. A lead is always saved to our database first. Sending it on to the CRM is best effort and never blocks it.
- **Each company's files are kept separate in storage.** Private documents are opened through short-lived signed links.

The full list of rules and known pitfalls is in [`CLAUDE.md`](CLAUDE.md). Read it before changing login, the database rules, uploads, maps or the site plan viewer.

---

## More documentation

- [`CLAUDE.md`](CLAUDE.md): rules, architecture notes and gotchas.
- [`docs/db-schema.md`](docs/db-schema.md): database tables.
- [`docs/api-design.md`](docs/api-design.md): server routes.
- [`docs/uiux-flow.md`](docs/uiux-flow.md): screen flows.
- [`web/SEO-SETUP.md`](web/SEO-SETUP.md): search-engine setup.

Some of the older design notes in `docs/` describe earlier plans (for example Mapbox and phone OTP). Where they disagree with this README or `CLAUDE.md`, the code and `CLAUDE.md` are correct.

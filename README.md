# Operator Dashboard

**A dashboard for companies that run managed office space.** You rent buildings from landlords and rent the desks out to your own clients. It shows how full each building is, what you earn, what you pay, and what is coming up next.

In the app it is called **Workspace**. It lives at `/admin/workspace` and is switched on company by company.

---

## The idea in one picture

```
 Landlord ──(lease: rent + CAM)──▶  YOU  ──(agreements: seats × price)──▶  Clients
                                     │
                         Buildings → Floors → Seats
```

- You **pay** the landlord rent and maintenance (CAM) for each building.
- You **earn** from clients who sign agreements for a number of seats on your floors, plus extra charges such as parking.
- What is left after rent and running costs is your **contribution** (your profit per building).

---

## The words it uses

| Word | Meaning |
|---|---|
| **Building** | A centre you operate, for example *Indiranagar One, Bengaluru*. |
| **Floor** | A floor in a building. It has **total seats** (capacity) and **billable seats** (the seats you can actually sell). |
| **Landlord lease** | Your rental contract with the building owner: rent, CAM, start date, lock-in period, notice period and yearly escalation. A building can have more than one. |
| **Lock-in** | The period when nobody can walk away from a contract. It ends on the lease or agreement start date plus the lock-in months. |
| **Client** | A company renting seats from you. |
| **Agreement** | A deal with a client. It moves through five stages: **Prospect → Site visit done → LOI done → Term sheet signed → Agreement signed**. Only *Agreement signed* earns revenue. The earlier stages are your **pipeline**. |
| **Seat allocation** | Which floor an agreement's seats sit on, and from when to when. |
| **Charge** | Something extra a client pays each month, such as parking. |
| **Operating cost** | What it costs you to run a building: housekeeping, electricity, staff and so on. |
| **Target price** | The price per seat you aim for in a building. |

---

## Screens

| Screen | What it shows |
|---|---|
| **Overview** | Occupancy, revenue against target, and contribution across all buildings. |
| **Buildings and floors** | Each building with a floor stack: occupied, committed, pipeline and vacant seats on every floor. Building tabs cover floors, landlord leases, operating costs, clients and documents. |
| **Clients** | Each client's revenue against target, who manages them, and where they sit. Totals by account manager. |
| **Agreements** | Every agreement and its stage, with seat allocations and extra charges. |
| **Finance** | Profit and loss, unit economics (price per seat, cost per seat, break-even occupancy), deposits and brokerage, and a 12-month forecast. |
| **Reports and exports** | Building financials, occupancy and pipeline. Every table downloads as **PDF** or **Excel**. |
| **Lease tracker** | What is coming up: lock-in ends, notice deadlines, rent escalations, agreements starting or ending. |
| **Excel import** | Upload a client sheet. Every row is checked and shown with its Excel row number before anything is saved. Bad rows are skipped, never half-saved. |
| **Data quality** | Missing or inconsistent data, each item with what to fix and a link to the place to fix it. |
| **Storage and safety** | Audit log of every change, import and export, plus built-in self-checks. |
| **Requirements map** | Which screen covers each item in the original requirements. |

**The filter bar** at the top offers *As of* date, City, Building, Stages and Search. Each screen shows only the filters it actually uses. The filters are kept in the web address, so a link opens with the same view, and exports print the filters they used.

**Documents:** upload a lease deed or fact sheet to a building and the dashboard reads details out of it, such as address, area and parking. You tick which values to use; nothing changes until you confirm. Lease terms found in a document are shown for you to enter on the Landlord lease tab.

---

## How the numbers are worked out

| Figure | How it is calculated |
|---|---|
| **Billable seats** (building) | Sum of the billable seats on its leasable floors (floors with no billable seats recorded are left out and flagged in Data quality) |
| **Occupancy** | Occupied seats ÷ billable seats |
| **Monthly value** (agreement) | Seats × price per seat (a quarterly price is divided by 3) |
| **Current revenue** | Monthly value of agreements that are signed and in force today. Building and finance screens also add charges and parking revenue. |
| **Target revenue** | Billable seats × the building's target price |
| **Landlord cost** | Rent + CAM of every lease in force (+ parking paid to the landlord) |
| **Contribution** | Revenue − landlord cost − operating costs |
| **Margin** | Contribution ÷ revenue |
| **Break-even occupancy** | Total monthly cost ÷ (billable seats × average price per seat) |
| **Lock-in end** | Start date + lock-in months. If that month is shorter, it falls on the month's last day: 31 Jan + 1 month = 28 Feb (29 Feb in a leap year). |

Change the **As of** date to see any of these on a past or future day.

### Rules that keep the numbers honest

1. **Each figure lives in one place only.** Rent and lock-in come only from the landlord lease, and billable seats only from the floors. The building form shows them read-only, with a note saying where to change them.
2. **Unknown means "Not available", never ₹0.** If an agreement has no price or no billing cycle, its revenue shows as *Not available* instead of quietly becoming zero. Data quality lists it so you can fix it.
3. **A client's contract value is counted once.** If a client sits on two floors, the value is shared between them by seats, never doubled.
4. **Exports match the screen.** A PDF or Excel file has the same rows, totals and filters you see.

---

## Who can use it

| Person | What they can do |
|---|---|
| **Company owner** | View and edit everything for their company. |
| **Company member** | View everything. Read-only. |
| **Platform staff** (Xplore SFT) | View and edit any company's Workspace, from that company's admin address. |

Someone gets access through an active row in the `members` table. Each company's data is kept apart by row-level security in the database, so one company can never read or change another's. If a company's subscription is anything other than **active** (for example on trial, past due or suspended), its Workspace locks for that company's people. The data is kept, and platform staff can still open it.

---

## Switching it on for a company

1. **Apply the database migrations** in [`supabase/migrations/`](supabase/migrations/), in order (the `*_operator_*` files). They add the `op_*` tables, the database guards, row-level security, audit triggers and the save/import functions.
   They build on the main BookSFT database, so the `public` schema must already have `companies`, `company_subscriptions`, `members` and `activity_log`, and the helper functions in the `private` schema. On a blank Supabase project they will fail.
2. **Turn it on:** set `operator_enabled = true` on the company's row in `company_subscriptions`.
3. **Give people access:** add a row to `members` for each person, linked to their login, with `is_active = true`. Set `is_owner = true` for those who should be able to edit.

The **Workspace** link then appears in that company's admin sidebar. Until all three steps are done, the link stays hidden and `/admin/workspace` returns "not found". Nothing else in the admin changes.

---

## Run it on your computer

**You need:** Node.js 22, pnpm 12, and access to the BookSFT Supabase database (or a copy of it) with the Workspace migrations applied.

```bash
cd web
pnpm install
cp .env.example .env.local   # fill in the three Supabase values
pnpm dev
```

Then sign in and open **`http://<company>.admin.localhost:3000/admin/workspace`**, using the company's short name. `*.localhost` works without any setup. On Windows, use `pnpm.cmd` if PowerShell blocks `pnpm`.

---

## Where the code is

```
web/
├── app/(workspace)/admin/workspace/   The screens (one folder per page)
├── app/api/operator/                  Document upload and download links
├── components/operator/               Tables, charts, filter bar, forms, import wizard
├── lib/operator/
│   ├── domain/        The business rules and maths (dates, capacity, finance, quality checks…)
│   ├── services/      Turns the data into what each screen shows
│   ├── repo/          Saving to the database
│   ├── __golden__/    "Golden" test figures that pin every number
│   ├── filters.ts     The filter bar and which filters each screen uses
│   └── export.ts      PDF and Excel export
└── types/operator.ts  Database row types
supabase/migrations/   The Workspace database tables and rules
```

The dashboard is self-contained. It has its own route group, its own styles and its own database tables (`op_buildings`, `op_floors`, `op_clients`, `op_agreements`, `op_allocations`, `op_leases`, `op_operating_costs`, `op_client_charges`, `op_documents`, `op_import_log`). It reads the `public` database schema. Documents are kept in a private storage bucket and opened through short-lived links.

---

## Testing

```bash
cd web
pnpm typecheck   # no TypeScript errors
pnpm lint        # 0 errors
pnpm test        # every test, including the golden figures
```

The **golden tests** (`lib/operator/__golden__`) check every figure on every screen for 3 dates × 6 filter combinations. If you change a calculation, these tests fail until you update the golden file, so money changes are always made on purpose and can be reviewed cell by cell.

GitHub runs these checks, plus a security audit and a production build, automatically on every push.

---

## More detail

- [`CLAUDE.md`](CLAUDE.md), section *Workspace*: the technical rules for this dashboard.
- [`supabase/migrations/`](supabase/migrations/): the exact database tables and rules.

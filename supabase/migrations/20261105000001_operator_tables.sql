-- Workspace (operator dashboard): op_* tables, checks, uniques, indexes, feature flag.
-- Spec: docs/superpowers/specs/2026-11-05-operator-dashboard-design.md  §5.1, §5.5
--
-- Foreign keys between op tables use the default NO ACTION (never RESTRICT) so that deleting
-- a company cascades through every op_* table. Company inheritance triggers, RLS policies
-- and audit land in later migrations; RLS is enabled here with NO policies (deny by default)
-- so the tables are never exposed through PostgREST in the meantime.

alter table company_subscriptions
  add column if not exists operator_enabled boolean not null default false;

-- ── op_buildings ─────────────────────────────────────────────────────────────
create table op_buildings (
  id               uuid primary key default gen_random_uuid(),
  company_id       uuid not null references companies(id) on delete cascade,
  code             text not null,
  name             text not null,
  city             text not null,
  region           text,
  micro_market     text,
  address          text,
  handover_rent    numeric(14,2),
  current_rent     numeric(14,2),
  lockin_end       date,
  lockin_status    text,
  total_area       numeric(14,2),
  total_seats      int,
  avg_price        numeric(14,2),
  target_price     numeric(14,2),
  current_revenue  numeric(14,2),
  parking_slots    int,
  parking_cost     numeric(14,2),
  parking_revenue  numeric(14,2),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  constraint op_buildings_code_format check (code ~ '^[A-Z0-9]{2,10}$'),
  constraint op_buildings_company_code_key unique (company_id, code),
  constraint op_buildings_lockin_status check (lockin_status in ('In lock-in', 'Out of lock-in')),
  constraint op_buildings_amounts_nonneg check (
    coalesce(handover_rent, 0) >= 0 and coalesce(current_rent, 0) >= 0 and coalesce(total_area, 0) >= 0
    and coalesce(total_seats, 0) >= 0 and coalesce(avg_price, 0) >= 0 and coalesce(target_price, 0) >= 0
    and coalesce(current_revenue, 0) >= 0 and coalesce(parking_slots, 0) >= 0
    and coalesce(parking_cost, 0) >= 0 and coalesce(parking_revenue, 0) >= 0)
);

-- ── op_floors ────────────────────────────────────────────────────────────────
create table op_floors (
  id               uuid primary key default gen_random_uuid(),
  company_id       uuid not null references companies(id) on delete cascade,
  building_id      uuid not null references op_buildings(id),
  label            text not null,
  level            int,
  type             text,
  leasable         boolean not null default true,
  total_seats      int,
  rentable_seats   int,
  target_seats     int,
  chargeable_area  numeric(14,2),
  carpet_area      numeric(14,2),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  constraint op_floors_label_format check (label ~ '^(G|B|\d{1,2}|\d{1,2}B)$'),
  constraint op_floors_building_label_key unique (building_id, label),
  constraint op_floors_type check (type in ('Office', 'Coworking', 'Amenity', 'Parking', 'Retail', 'Other')),
  constraint op_floors_rentable_le_total check (rentable_seats <= total_seats),
  constraint op_floors_carpet_le_chargeable check (carpet_area <= chargeable_area),
  constraint op_floors_amounts_nonneg check (
    coalesce(total_seats, 0) >= 0 and coalesce(rentable_seats, 0) >= 0 and coalesce(target_seats, 0) >= 0
    and coalesce(chargeable_area, 0) >= 0 and coalesce(carpet_area, 0) >= 0)
);
create index op_floors_company_idx on op_floors (company_id);

-- ── op_clients ───────────────────────────────────────────────────────────────
create table op_clients (
  id          uuid primary key default gen_random_uuid(),
  company_id  uuid not null references companies(id) on delete cascade,
  name        text not null,
  alias       text not null,
  industry    text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint op_clients_alias_format check (alias ~ '^[A-Z0-9]{2,6}$'),
  constraint op_clients_company_alias_key unique (company_id, alias)
);

-- ── op_agreements ────────────────────────────────────────────────────────────
create table op_agreements (
  id                        uuid primary key default gen_random_uuid(),
  company_id                uuid not null references companies(id) on delete cascade,
  client_id                 uuid not null references op_clients(id),
  stage                     text not null,
  manager                   text,
  signed_date               date,
  start_date                date not null,
  end_date                  date,
  workstations              int not null,
  price_per_ws              numeric(14,2),
  billing                   text,
  lockin_months             int,
  notice_months             int,
  deposit                   numeric(14,2),
  broker                    text,
  broker_pct                numeric(6,3),
  escalation_pct            numeric(6,3),
  capacity_override_reason  text,
  created_at                timestamptz not null default now(),
  updated_at                timestamptz not null default now(),
  constraint op_agreements_stage check (stage in ('prospect', 'site_visit', 'loi', 'term_signed', 'agreement_signed')),
  constraint op_agreements_billing check (billing in ('monthly', 'quarterly')),
  constraint op_agreements_workstations_min check (workstations >= 1),
  constraint op_agreements_dates_ordered check (end_date >= start_date),
  constraint op_agreements_signed_needs_date check (stage not in ('term_signed', 'agreement_signed') or signed_date is not null),
  constraint op_agreements_signed_le_start check (signed_date <= start_date),
  constraint op_agreements_amounts_nonneg check (
    coalesce(price_per_ws, 0) >= 0 and coalesce(deposit, 0) >= 0 and coalesce(broker_pct, 0) >= 0
    and coalesce(escalation_pct, 0) >= 0 and coalesce(lockin_months, 0) >= 0 and coalesce(notice_months, 0) >= 0)
);
create index op_agreements_stage_dates_idx on op_agreements (company_id, stage, start_date, end_date);
create index op_agreements_client_idx on op_agreements (client_id);

-- ── op_allocations ───────────────────────────────────────────────────────────
create table op_allocations (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid not null references companies(id) on delete cascade,
  agreement_id  uuid not null references op_agreements(id) on delete cascade,
  floor_id      uuid not null references op_floors(id),
  workstations  int not null,
  start_date    date not null,
  end_date      date,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint op_allocations_workstations_min check (workstations >= 1),
  constraint op_allocations_dates_ordered check (end_date >= start_date)
);
create index op_allocations_floor_dates_idx on op_allocations (floor_id, start_date, end_date);
create index op_allocations_agreement_idx on op_allocations (agreement_id);

-- ── op_leases (UI: head leases) ──────────────────────────────────────────────
create table op_leases (
  id              uuid primary key default gen_random_uuid(),
  company_id      uuid not null references companies(id) on delete cascade,
  building_id     uuid not null references op_buildings(id),
  landlord        text not null,
  start_date      date not null,
  end_date        date,
  lockin_months   int,
  notice_months   int,
  rent            numeric(14,2),
  cam             numeric(14,2),
  escalation_pct  numeric(6,3),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint op_leases_dates_ordered check (end_date >= start_date),
  constraint op_leases_amounts_nonneg check (
    coalesce(rent, 0) >= 0 and coalesce(cam, 0) >= 0 and coalesce(escalation_pct, 0) >= 0
    and coalesce(lockin_months, 0) >= 0 and coalesce(notice_months, 0) >= 0)
);
create index op_leases_building_idx on op_leases (building_id);

-- ── op_operating_costs ───────────────────────────────────────────────────────
create table op_operating_costs (
  id           uuid primary key default gen_random_uuid(),
  company_id   uuid not null references companies(id) on delete cascade,
  building_id  uuid not null references op_buildings(id),
  category     text not null,
  description  text,
  amount       numeric(14,2),
  start_date   date not null,
  end_date     date,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  constraint op_operating_costs_dates_ordered check (end_date >= start_date),
  constraint op_operating_costs_amount_nonneg check (amount >= 0)
);
create index op_operating_costs_building_idx on op_operating_costs (building_id);

-- ── op_client_charges ────────────────────────────────────────────────────────
create table op_client_charges (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid not null references companies(id) on delete cascade,
  agreement_id  uuid not null references op_agreements(id) on delete cascade,
  floor_id      uuid not null references op_floors(id),
  category      text not null,
  description   text,
  amount        numeric(14,2),
  start_date    date not null,
  end_date      date,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint op_client_charges_dates_ordered check (end_date >= start_date),
  constraint op_client_charges_amount_nonneg check (amount >= 0)
);
create index op_client_charges_agreement_idx on op_client_charges (agreement_id);
create index op_client_charges_floor_idx on op_client_charges (floor_id);

-- ── op_documents ─────────────────────────────────────────────────────────────
create table op_documents (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid not null references companies(id) on delete cascade,
  building_id   uuid not null references op_buildings(id),
  file_name     text not null,
  size_bytes    bigint,
  mime          text,
  category      text not null,
  storage_path  text not null,
  uploaded_by   uuid references members(id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint op_documents_category check (category in (
    'Lease agreement', 'Fact sheet', 'Floor plan', 'Occupancy certificate',
    'Parking agreement', 'Invoice', 'Photo', 'Other')),
  constraint op_documents_size_nonneg check (size_bytes >= 0)
);
create index op_documents_building_idx on op_documents (building_id);

-- ── op_import_log ────────────────────────────────────────────────────────────
create table op_import_log (
  id              uuid primary key default gen_random_uuid(),
  company_id      uuid not null references companies(id) on delete cascade,
  file_name       text not null,
  file_sha256     text not null,
  stage           text not null,
  rows_ready      int not null default 0,
  rows_warning    int not null default 0,
  rows_error      int not null default 0,
  rows_committed  int not null default 0,
  committed_by    uuid references members(id) on delete set null,
  committed_at    timestamptz not null default now(),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint op_import_log_stage check (stage in ('prospect', 'site_visit', 'loi', 'term_signed', 'agreement_signed')),
  constraint op_import_log_counts_nonneg check (
    rows_ready >= 0 and rows_warning >= 0 and rows_error >= 0 and rows_committed >= 0)
);
create index op_import_log_company_idx on op_import_log (company_id, committed_at desc);

-- ── updated_at triggers + RLS (policies follow in a later migration) ─────────
do $$
declare t text;
begin
  foreach t in array array[
    'op_buildings', 'op_floors', 'op_clients', 'op_agreements', 'op_allocations',
    'op_leases', 'op_operating_costs', 'op_client_charges', 'op_documents', 'op_import_log']
  loop
    execute format('create trigger %I before update on %I for each row execute function private.touch_updated_at()',
                   t || '_touch', t);
    execute format('alter table %I enable row level security', t);
  end loop;
end $$;

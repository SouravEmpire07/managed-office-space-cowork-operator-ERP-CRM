-- Workspace (operator dashboard) — staged Excel import commit.
--
-- SECURITY INVOKER (RLS applies; the company-inheritance and cross-tenant triggers run on every
-- insert). Every row the browser sends is re-checked against the data as it is NOW, so a floor
-- filled between the preview and the commit is skipped and reported, never over-booked. Rows are
-- identified by their real Excel row number. Rows that fail are skipped; the rest commit in one
-- transaction, together with the op_import_log line. Business errors on the call itself follow
-- v2's style (errcode P0001, plain message, field in detail, fix in hint).
--
-- Payload per row (all optional except what the checks below require):
--   excel, code, floor, alias, name, industry, workstations, price, billing, signed, start, end,
--   lockin, notice, deposit, broker, brokerPct, manager        (dates are yyyy-mm-dd)
-- p_file = { name, sha256, ready, warning, error }  (the preview's counts, kept in the log).

-- Reads one optional number cell. Returns the value rounded to the column's scale, or an error
-- sentence naming the column. Never raises, so one bad cell skips its row and nothing else.
create or replace function private.op_import_num(
  p_txt text, p_label text, p_scale int, p_max numeric, p_whole boolean,
  out val numeric, out err text
) returns record
language plpgsql
immutable
security invoker
set search_path = public, pg_temp
as $$
declare v numeric;
begin
  if nullif(btrim(p_txt), '') is null then return; end if;
  -- shape check first (no exception block: a subtransaction per cell is what made big files slow)
  if btrim(p_txt) !~ '^[+-]?(\d{1,15}(\.\d{0,40})?|\.\d{1,40})([eE][+-]?\d{1,2})?$' then
    err := p_label || ' is not a number.';
    return;
  end if;
  v := btrim(p_txt)::numeric;
  if v < 0 then
    err := p_label || ' cannot be negative.';
  elsif p_whole and v <> trunc(v) then
    err := p_label || ' must be a whole number.';
  elsif round(v, p_scale) > p_max then
    err := case when p_max = 100 then p_label || ' cannot be more than 100.' else p_label || ' is too large.' end;
  else
    val := round(v, p_scale);
  end if;
end;
$$;

revoke execute on function private.op_import_num(text, text, int, numeric, boolean) from public, anon;
grant execute on function private.op_import_num(text, text, int, numeric, boolean) to authenticated;

-- yyyy-mm-dd text to a date, or null when it is not a real calendar date. Never raises.
create or replace function private.op_import_date(p text) returns date
language sql immutable security invoker set search_path = public, pg_temp
as $$
  select case
    when p ~ '^(19|20|21)\d\d-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$'
     and substr(p, 9, 2)::int <= extract(day from (make_date(substr(p, 1, 4)::int, substr(p, 6, 2)::int, 1)
                                                   + interval '1 month - 1 day'))::int
    then p::date end
$$;

revoke execute on function private.op_import_date(text) from public, anon;
grant execute on function private.op_import_date(text) to authenticated;

create or replace function public.op_commit_import(
  p_company uuid,
  p_stage   text,
  p_rows    jsonb,
  p_file    jsonb
) returns jsonb
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  c_int   constant text := '^\d{1,9}$';
  v_bmap     jsonb;                    -- building code -> id (loaded once: RLS is evaluated per query, not per row)
  v_fmap     jsonb;                    -- building id|floor label -> {id, leasable, rentable}
  v_cmap     jsonb;                    -- existing occupier aliases
  v_used     jsonb := '{}'::jsonb;     -- floor id -> seats already taken by earlier rows of this import
  v_n        int := 0;
  j          jsonb;
  v_excel    int;
  v_msg      text;
  v_code     text;
  v_label    text;
  v_alias    text;
  v_name     text;
  v_ws       int;
  v_start    date;
  v_end      date;
  v_signed   date;
  v_price    numeric;
  v_lockin   numeric;
  v_notice   numeric;
  v_deposit  numeric;
  v_bpct     numeric;
  n          record;
  v_b_id     uuid;
  v_f_id     uuid;
  v_f_leas   boolean;
  v_f_rent   int;
  v_f        jsonb;
  v_fcode    text;
  v_exist    int;
  v_over     int;
  v_clients_new int := 0;
  v_agr      int := 0;
  v_committed jsonb;
  v_skipped   jsonb;
  v_sha      text := lower(coalesce(p_file ->> 'sha256', ''));
begin
  -- the call itself -----------------------------------------------------------------
  if p_stage is null or p_stage not in ('prospect', 'site_visit', 'loi', 'term_signed', 'agreement_signed') then
    raise exception using errcode = 'P0001', message = 'Pick a stage.', detail = 'stage', hint = 'Choose the stage these agreements are at.';
  end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) = 0 then
    raise exception using errcode = 'P0001', message = 'There are no rows to import.', detail = '_', hint = 'Choose a file with at least one row.';
  end if;
  if jsonb_array_length(p_rows) > 5000 then
    raise exception using errcode = 'P0001', message = 'That file has too many rows.', detail = '_', hint = 'Import 5,000 rows or fewer at a time.';
  end if;
  if v_sha !~ '^[0-9a-f]{64}$' then
    raise exception using errcode = 'P0001', message = 'The file could not be identified.', detail = '_', hint = 'Choose the file again.';
  end if;
  if not (private.is_staff() or private.is_owner_of(p_company)) then
    raise exception using errcode = 'P0001', message = 'You do not have permission to import.', detail = '_', hint = 'Ask the company owner to import this file.';
  end if;

  -- Serialise with op_save_agreement (20261105000005_operator_save_agreement.sql): same lock key,
  -- taken before any capacity read, so an import and an agreement save cannot both pass the check.
  perform pg_advisory_xact_lock(hashtextextended(p_company::text, 0));

  -- Accepted and skipped rows go into temp tables (appending to a jsonb value per row is quadratic).
  drop table if exists pg_temp.imp_ok;
  drop table if exists pg_temp.imp_skip;
  drop table if exists pg_temp.imp_grp;
  drop table if exists pg_temp.imp_agr;
  create temp table imp_ok (
    excel int, floor_id uuid, alias text, name text, industry text, ws int, price numeric, billing text,
    signed date, start_date date, end_date date, lockin int, notice int, deposit numeric, broker text,
    broker_pct numeric, manager text
  ) on commit drop;
  create temp table imp_skip (seq bigint generated always as identity, excel int, message text) on commit drop;

  select coalesce(jsonb_object_agg(b.code, b.id), '{}'::jsonb) into v_bmap from op_buildings b where b.company_id = p_company;
  select coalesce(jsonb_object_agg(f.building_id::text || '|' || upper(f.label),
                  jsonb_build_object('id', f.id, 'leasable', f.leasable, 'rentable', f.rentable_seats)), '{}'::jsonb)
    into v_fmap from op_floors f where f.company_id = p_company;
  select coalesce(jsonb_object_agg(c.alias, true), '{}'::jsonb) into v_cmap from op_clients c where c.company_id = p_company;

  -- re-check every row against the data as it is now ----------------------------------
  for j in select value from jsonb_array_elements(p_rows) loop
    v_n := v_n + 1;
    v_msg := null;
    v_excel := case when (j ->> 'excel') ~ c_int then (j ->> 'excel')::int else v_n + 1 end;

    v_code  := upper(btrim(coalesce(j ->> 'code', '')));
    v_label := upper(btrim(coalesce(j ->> 'floor', '')));
    v_alias := upper(btrim(coalesce(j ->> 'alias', '')));
    v_name  := btrim(coalesce(j ->> 'name', ''));

    v_b_id := null; v_f_id := null; v_f_leas := null; v_f_rent := null;
    if v_code = '' then
      v_msg := 'Centre Code is empty.';
    else
      v_b_id := (v_bmap ->> v_code)::uuid;
      if v_b_id is null then v_msg := format('Centre Code %s is not in your data.', v_code); end if;
    end if;

    if v_msg is null then
      if v_label = '' then
        v_msg := 'Floor is empty.';
      else
        v_f := v_fmap -> (v_b_id::text || '|' || v_label);
        v_f_id := (v_f ->> 'id')::uuid; v_f_leas := (v_f ->> 'leasable')::boolean; v_f_rent := (v_f ->> 'rentable')::int;
        if v_f_id is null then v_msg := format('Floor %s does not exist in %s.', v_label, v_code);
        elsif not v_f_leas then v_msg := format('Floor %s in %s is not leasable.', v_label, v_code);
        end if;
      end if;
    end if;

    if v_msg is null then
      if v_alias !~ '^[A-Z0-9]{2,6}$' then
        v_msg := format('Client ID "%s" must be 2–6 letters or digits.', coalesce(j ->> 'alias', ''));
      elsif v_name = '' and not (v_cmap ? v_alias) then
        v_msg := format('Client ID %s is new, so Client Name is required.', v_alias);
      end if;
    end if;

    v_ws := null;
    if v_msg is null then
      if (j ->> 'workstations') ~ c_int then v_ws := (j ->> 'workstations')::int; end if;
      if v_ws is null or v_ws < 1 then v_msg := 'WS Count must be a whole number above 0.';
      elsif v_ws > 100000 then v_msg := 'WS Count is too large.';
      end if;
    end if;

    -- optional numbers: unreadable, negative or too large for the column skips the row, never a silent 0
    v_price := null; v_lockin := null; v_notice := null; v_deposit := null; v_bpct := null;
    if v_msg is null then
      select * into n from private.op_import_num(j ->> 'price', 'Price/WS', 2, 999999999999.99, false);
      v_price := n.val; v_msg := n.err;
    end if;
    if v_msg is null then
      select * into n from private.op_import_num(j ->> 'lockin', 'Lock-In Period', 0, 1200, true);
      v_lockin := n.val; v_msg := n.err;
    end if;
    if v_msg is null then
      select * into n from private.op_import_num(j ->> 'notice', 'Notice Period', 0, 1200, true);
      v_notice := n.val; v_msg := n.err;
    end if;
    if v_msg is null then
      select * into n from private.op_import_num(j ->> 'deposit', 'Security Deposit', 2, 999999999999.99, false);
      v_deposit := n.val; v_msg := n.err;
    end if;
    if v_msg is null then
      select * into n from private.op_import_num(j ->> 'brokerPct', 'Broker Percentage', 3, 100, false);
      v_bpct := n.val; v_msg := n.err;
    end if;

    -- dates
    v_start := null; v_end := null; v_signed := null;
    if v_msg is null then
      if nullif(j ->> 'start', '') is null then
        v_msg := 'Start Date is empty.';
      else
        v_start := private.op_import_date(j ->> 'start');
        if v_start is null then v_msg := format('Start Date "%s" is not a valid date.', j ->> 'start'); end if;
      end if;
    end if;
    if v_msg is null and nullif(j ->> 'end', '') is not null then
      v_end := private.op_import_date(j ->> 'end');
      if v_end is null then v_msg := format('End Date "%s" is not a valid date.', j ->> 'end'); end if;
    end if;
    if v_msg is null and nullif(j ->> 'signed', '') is not null then
      v_signed := private.op_import_date(j ->> 'signed');
      if v_signed is null then v_msg := format('Agreement Signed Date "%s" is not a valid date.', j ->> 'signed'); end if;
    end if;
    if v_msg is null and v_end is not null and v_end < v_start then
      v_msg := 'End Date is before Start Date.';
    end if;
    if v_msg is null and p_stage in ('term_signed', 'agreement_signed') and v_signed is null then
      v_msg := 'This stage needs an Agreement Signed Date.';
    end if;
    if v_msg is null and v_signed is not null and v_signed > v_start then
      v_msg := 'Agreement Signed Date is after the Start Date.';
    end if;

    -- cumulative signed capacity on the floor, as of the row's start date (agreement_signed only)
    if v_msg is null and p_stage = 'agreement_signed' and coalesce(v_f_rent, 0) > 0 then
      select coalesce(sum(x.workstations), 0) into v_exist
      from op_allocations x join op_agreements ag on ag.id = x.agreement_id
      where x.floor_id = v_f_id and ag.stage = 'agreement_signed'
        and (x.end_date is null or x.end_date >= v_start);
      v_over := v_exist + coalesce((v_used ->> v_f_id::text)::int, 0) + v_ws - v_f_rent;
      if v_over > 0 then
        v_fcode := v_code || '-F' || case when v_label ~ '^\d+$' then lpad(v_label, 2, '0') else v_label end;
        v_msg := format('Floor %s would be over capacity by %s seats (%s rentable).', v_fcode, v_over, v_f_rent);
      end if;
    end if;

    if v_msg is not null then
      insert into imp_skip (excel, message) values (v_excel, v_msg);
      continue;
    end if;

    v_used := jsonb_set(v_used, array[v_f_id::text], to_jsonb(coalesce((v_used ->> v_f_id::text)::int, 0) + v_ws));
    insert into imp_ok values (
      v_excel, v_f_id, v_alias, v_name, nullif(btrim(coalesce(j ->> 'industry', '')), ''), v_ws, v_price,
      case when lower(btrim(coalesce(j ->> 'billing', ''))) like 'q%' then 'quarterly' else 'monthly' end,
      v_signed, v_start, v_end, v_lockin::int, v_notice::int, v_deposit,
      nullif(btrim(coalesce(j ->> 'broker', '')), ''), v_bpct, nullif(btrim(coalesce(j ->> 'manager', '')), ''));
  end loop;

  -- write (set-based) -----------------------------------------------------------------
  -- clients: create the missing aliases (the first row that names them supplies the name)
  insert into op_clients (company_id, name, alias, industry)
  select p_company, d.name, d.alias, d.industry
  from (
    select distinct on (o.alias) o.alias, o.name, o.industry
    from imp_ok o order by o.alias, (o.name = ''), o.excel
  ) d
  where not exists (select 1 from op_clients c where c.company_id = p_company and c.alias = d.alias)
  on conflict (company_id, alias) do nothing;
  get diagnostics v_clients_new = row_count;

  -- one agreement per distinct set of terms (nulls compare equal in a window ordering)
  create temp table imp_grp on commit drop as
    select o.*, dense_rank() over (order by o.alias, o.signed, o.start_date, o.end_date, o.price, o.billing,
                                   o.lockin, o.notice, o.deposit, o.broker, o.broker_pct, o.manager) as grp
    from imp_ok o;
  create temp table imp_agr on commit drop as
    select g.grp, gen_random_uuid() as id, g.alias, g.signed, g.start_date, g.end_date, g.price, g.billing,
           g.lockin, g.notice, g.deposit, g.broker, g.broker_pct, g.manager, sum(g.ws)::int as ws
    from imp_grp g
    group by g.grp, g.alias, g.signed, g.start_date, g.end_date, g.price, g.billing, g.lockin, g.notice,
             g.deposit, g.broker, g.broker_pct, g.manager;

  insert into op_agreements (
    id, company_id, client_id, stage, manager, signed_date, start_date, end_date, workstations, price_per_ws,
    billing, lockin_months, notice_months, deposit, broker, broker_pct
  )
  select a.id, p_company, c.id, p_stage, a.manager, a.signed, a.start_date, a.end_date, a.ws, a.price,
         a.billing, a.lockin, a.notice, a.deposit, a.broker, a.broker_pct
  from imp_agr a
  join op_clients c on c.company_id = p_company and c.alias = a.alias
  order by a.grp;
  get diagnostics v_agr = row_count;

  insert into op_allocations (company_id, agreement_id, floor_id, workstations, start_date, end_date)
  select p_company, a.id, g.floor_id, sum(g.ws)::int, a.start_date, a.end_date
  from imp_grp g join imp_agr a on a.grp = g.grp
  group by a.id, g.floor_id, a.start_date, a.end_date;

  select coalesce(jsonb_agg(excel order by excel), '[]'::jsonb) into v_committed from imp_ok;
  select coalesce(jsonb_agg(jsonb_build_object('excel', excel, 'message', message) order by seq), '[]'::jsonb)
    into v_skipped from imp_skip;

  insert into op_import_log (company_id, file_name, file_sha256, stage, rows_ready, rows_warning, rows_error, rows_committed, committed_by)
  values (
    p_company, coalesce(nullif(btrim(p_file ->> 'name'), ''), 'import'), v_sha, p_stage,
    case when (p_file ->> 'ready') ~ c_int then (p_file ->> 'ready')::int else 0 end,
    case when (p_file ->> 'warning') ~ c_int then (p_file ->> 'warning')::int else 0 end,
    case when (p_file ->> 'error') ~ c_int then (p_file ->> 'error')::int else 0 end,
    jsonb_array_length(v_committed),
    (select m.id from members m where m.id = auth.uid())
  );

  return jsonb_build_object('committed', v_committed, 'skipped', v_skipped, 'agreements', v_agr, 'clients', v_clients_new);
end;
$$;

revoke execute on function public.op_commit_import(uuid, text, jsonb, jsonb) from public, anon;
grant execute on function public.op_commit_import(uuid, text, jsonb, jsonb) to authenticated;

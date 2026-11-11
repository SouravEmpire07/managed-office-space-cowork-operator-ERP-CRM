-- Workspace (operator dashboard) — atomic agreement + allocations save.
--
-- SECURITY INVOKER: RLS applies, so a member of another company (or a non-owner) cannot
-- write; the company-inheritance / cross-tenant triggers still run on every row. Business
-- errors follow v2's style (enforce_project_limit): errcode P0001, one plain sentence as the
-- message, the form field as detail, the fix as hint. The whole function is one transaction,
-- so a failure at any point (including a guard trigger on a later row) leaves the agreement
-- and its allocations exactly as they were.

create or replace function public.op_save_agreement(
  p_agreement jsonb,
  p_allocations jsonb,
  p_override_reason text
) returns uuid
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_id         uuid := nullif(p_agreement ->> 'id', '')::uuid;
  v_client     uuid := nullif(p_agreement ->> 'client_id', '')::uuid;
  v_company    uuid;
  v_stage      text := nullif(p_agreement ->> 'stage', '');
  v_start      date := nullif(p_agreement ->> 'start_date', '')::date;
  v_end        date := nullif(p_agreement ->> 'end_date', '')::date;
  v_signed     date := nullif(p_agreement ->> 'signed_date', '')::date;
  v_ws         int  := nullif(p_agreement ->> 'workstations', '')::int;
  v_reason     text := nullif(btrim(coalesce(p_override_reason, '')), '');
  v_rows       jsonb := coalesce(p_allocations, '[]'::jsonb);
  v_seats      int;
  v_over       text;
  v_stored     text := null;
  r            record;
begin
  -- required fields -----------------------------------------------------------------
  if v_client is null then
    raise exception using errcode = 'P0001', message = 'Pick an occupier.', detail = 'client', hint = 'Choose who this agreement is with.';
  end if;
  select company_id into v_company from op_clients where id = v_client;
  if v_company is null then
    raise exception using errcode = 'P0001', message = 'That occupier was not found.', detail = 'client', hint = 'Pick an occupier from the list.';
  end if;
  if v_stage is null or v_stage not in ('prospect', 'site_visit', 'loi', 'term_signed', 'agreement_signed') then
    raise exception using errcode = 'P0001', message = 'Pick a stage.', detail = 'stage', hint = 'Choose where this agreement is in the sales order.';
  end if;
  if v_start is null then
    raise exception using errcode = 'P0001', message = 'Start date is required.', detail = 'start', hint = 'Enter the date the agreement starts.';
  end if;
  if v_ws is null then
    raise exception using errcode = 'P0001', message = 'Workstations are required.', detail = 'ws', hint = 'Enter the contracted number of workstations.';
  end if;
  if v_ws < 1 then
    raise exception using errcode = 'P0001', message = 'Workstations must be a whole number above 0.', detail = 'ws', hint = 'Enter 1 or more.';
  end if;
  if v_end is not null and v_end < v_start then
    raise exception using errcode = 'P0001', message = 'End date is before start date.', detail = 'end', hint = 'Move the end date after the start date.';
  end if;
  if v_stage in ('term_signed', 'agreement_signed') and v_signed is null then
    raise exception using errcode = 'P0001', message = 'This stage needs a signed date.', detail = 'signed', hint = 'Enter the date it was signed, or pick an earlier stage.';
  end if;
  if v_signed is not null and v_signed > v_start then
    raise exception using errcode = 'P0001', message = 'Signed date is after the start date.', detail = 'signed', hint = 'Signing cannot come after the start date.';
  end if;

  -- editing: the agreement must exist and be visible -------------------------------
  if v_id is not null then
    perform 1 from op_agreements where id = v_id;
    if not found then
      raise exception using errcode = 'P0001', message = 'This agreement no longer exists.', detail = '_', hint = 'Reload the page.';
    end if;
  end if;

  -- allocation rows -----------------------------------------------------------------
  -- normalised once (start defaults to the agreement's start), then expanded with jsonb_to_recordset
  v_rows := coalesce((
    select jsonb_agg(jsonb_build_object(
      'floor_id', nullif(x ->> 'floor_id', ''), 'ws', nullif(x ->> 'workstations', '')::int,
      'start_date', coalesce(nullif(x ->> 'start_date', '')::date, v_start), 'end_date', nullif(x ->> 'end_date', '')::date))
    from jsonb_array_elements(v_rows) x), '[]'::jsonb);

  for r in select * from jsonb_to_recordset(v_rows) as m(floor_id uuid, ws int, start_date date, end_date date) loop
    if r.floor_id is null or r.ws is null or r.ws < 1 then
      raise exception using errcode = 'P0001', message = 'Each floor row needs a floor and a seat count above 0.', detail = 'alloc', hint = 'Pick a floor and enter at least 1 seat, or remove the row.';
    end if;
    if r.end_date is not null and r.end_date < r.start_date then
      raise exception using errcode = 'P0001', message = 'A floor row ends before it starts.', detail = 'alloc', hint = 'Move the row''s end date after its start date.';
    end if;
    if r.start_date < v_start or (v_end is not null and r.end_date is not null and r.end_date > v_end) then
      raise exception using errcode = 'P0001', message = 'Floor dates must sit inside the agreement dates.', detail = 'alloc', hint = 'Change the floor row''s dates, or the agreement''s.';
    end if;
    perform 1 from op_floors where id = r.floor_id;
    if not found then
      raise exception using errcode = 'P0001', message = 'A floor in this agreement was not found.', detail = 'alloc', hint = 'Pick a floor from the list.';
    end if;
  end loop;

  select coalesce(sum(m.ws), 0) into v_seats from jsonb_to_recordset(v_rows) as m(floor_id uuid, ws int, start_date date, end_date date);
  if v_seats > v_ws then
    raise exception using errcode = 'P0001',
      message = format('%s seats allocated but only %s contracted.', v_seats, v_ws),
      detail = 'alloc', hint = 'Reduce seats, or raise the contracted count.';
  end if;

  -- capacity (agreement_signed only) -----------------------------------------------
  -- Serialise concurrent saves per company so two forms cannot both pass the check.
  perform pg_advisory_xact_lock(hashtextextended(v_company::text, 0));
  if v_stage = 'agreement_signed' then
    select string_agg(code || ' by ' || (others + mine - rentable), ', ' order by code) into v_over
    from (
      select b.code || '-F' || case when f.label ~ '^\d+$' then lpad(f.label, 2, '0') else f.label end as code,
             f.rentable_seats as rentable,
             (select sum(m.ws) from jsonb_to_recordset(v_rows) as m(floor_id uuid, ws int, start_date date, end_date date) where m.floor_id = f.id) as mine,
             coalesce((
               select sum(x.workstations)
               from op_allocations x
               join op_agreements ag on ag.id = x.agreement_id
               where x.floor_id = f.id
                 and ag.stage = 'agreement_signed'
                 and ag.id is distinct from v_id
                 and exists (
                   select 1 from jsonb_to_recordset(v_rows) as m(floor_id uuid, ws int, start_date date, end_date date)
                   where m.floor_id = f.id
                     and (x.end_date is null or x.end_date >= m.start_date)
                     and (m.end_date is null or x.start_date <= m.end_date))
             ), 0) as others
      from op_floors f
      join op_buildings b on b.id = f.building_id
      where f.id in (select m.floor_id from jsonb_to_recordset(v_rows) as m(floor_id uuid, ws int, start_date date, end_date date))
        and f.leasable and coalesce(f.rentable_seats, 0) > 0
    ) t
    where others + mine > rentable;

    if v_over is not null then
      if v_reason is null then
        raise exception using errcode = 'P0001',
          message = 'Over rentable capacity on ' || v_over || '.',
          detail = 'override_reason', hint = 'Reduce seats, or give a reason to save anyway.';
      end if;
      v_stored := v_reason;
    end if;
  end if;

  -- write ---------------------------------------------------------------------------
  if v_id is null then
    insert into op_agreements (
      company_id, client_id, stage, manager, signed_date, start_date, end_date, workstations, price_per_ws,
      billing, lockin_months, notice_months, deposit, broker, broker_pct, escalation_pct, capacity_override_reason
    ) values (
      v_company, v_client, v_stage, nullif(btrim(p_agreement ->> 'manager'), ''), v_signed, v_start, v_end, v_ws,
      nullif(p_agreement ->> 'price_per_ws', '')::numeric, nullif(p_agreement ->> 'billing', ''),
      nullif(p_agreement ->> 'lockin_months', '')::int, nullif(p_agreement ->> 'notice_months', '')::int,
      nullif(p_agreement ->> 'deposit', '')::numeric, nullif(btrim(p_agreement ->> 'broker'), ''),
      nullif(p_agreement ->> 'broker_pct', '')::numeric, nullif(p_agreement ->> 'escalation_pct', '')::numeric,
      v_stored
    ) returning id into v_id;
  else
    update op_agreements set
      client_id = v_client, stage = v_stage, manager = nullif(btrim(p_agreement ->> 'manager'), ''),
      signed_date = v_signed, start_date = v_start, end_date = v_end, workstations = v_ws,
      price_per_ws = nullif(p_agreement ->> 'price_per_ws', '')::numeric, billing = nullif(p_agreement ->> 'billing', ''),
      lockin_months = nullif(p_agreement ->> 'lockin_months', '')::int,
      notice_months = nullif(p_agreement ->> 'notice_months', '')::int,
      deposit = nullif(p_agreement ->> 'deposit', '')::numeric, broker = nullif(btrim(p_agreement ->> 'broker'), ''),
      broker_pct = nullif(p_agreement ->> 'broker_pct', '')::numeric,
      escalation_pct = nullif(p_agreement ->> 'escalation_pct', '')::numeric,
      capacity_override_reason = v_stored
    where id = v_id;
    if not found then
      raise exception using errcode = 'P0001', message = 'This agreement could not be saved.', detail = '_', hint = 'You may not have permission to edit it. Reload the page.';
    end if;
    delete from op_allocations where agreement_id = v_id;
  end if;

  insert into op_allocations (company_id, agreement_id, floor_id, workstations, start_date, end_date)
  select v_company, v_id, m.floor_id, m.ws, m.start_date, m.end_date
  from jsonb_to_recordset(v_rows) as m(floor_id uuid, ws int, start_date date, end_date date);

  return v_id;
end;
$$;

revoke execute on function public.op_save_agreement(jsonb, jsonb, text) from public, anon;
grant execute on function public.op_save_agreement(jsonb, jsonb, text) to authenticated;

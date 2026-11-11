-- Operator dashboard: audit op_* changes into activity_log, and the op_log_event RPC (spec 5.4).

-- SECURITY DEFINER because activity_log has a read policy only.
-- Company purge: when the row's company is already gone, inserting its id would violate
-- activity_log's FK and abort the purge, so company_id is written as null (as the lifecycle cron does).
create or replace function private.op_audit()
returns trigger language plpgsql security definer
set search_path = public, private, pg_temp as $$
declare
  v_row     jsonb := to_jsonb(case when tg_op = 'DELETE' then old else new end);
  v_company uuid  := (v_row ->> 'company_id')::uuid;
  v_actor   uuid  := auth.uid();
  v_email   text;
  v_staff   boolean := false;
begin
  if v_actor is not null then
    select m.email, (m.company_id is null) into v_email, v_staff
      from members m where m.id = v_actor;
    v_staff := coalesce(v_staff, false);
  end if;

  if v_company is not null
     and not exists (select 1 from companies c where c.id = v_company) then
    v_company := null;
  end if;

  insert into activity_log
    (company_id, actor_id, actor_email, is_staff, entity_type, entity_id, action, before, after)
  values (
    v_company,
    case when exists (select 1 from members m where m.id = v_actor) then v_actor end,
    v_email, v_staff, tg_table_name, (v_row ->> 'id')::uuid, lower(tg_op),
    case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end,
    case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end
  );
  return null;
end $$;

revoke all on function private.op_audit() from public, anon, authenticated;

do $$
declare t text;
begin
  foreach t in array array['op_buildings','op_floors','op_clients','op_agreements','op_allocations',
                           'op_leases','op_operating_costs','op_client_charges','op_documents']
  loop
    execute format('drop trigger if exists %I on public.%I', t || '_audit', t);
    execute format(
      'create trigger %I after insert or update or delete on public.%I
         for each row execute function private.op_audit()', t || '_audit', t);
  end loop;
end $$;

create or replace function public.op_log_event(p_company uuid, p_action text, p_details jsonb)
returns void language plpgsql security definer
set search_path = public, private, pg_temp as $$
declare
  v_email text;
  v_staff boolean;
begin
  if auth.uid() is null
     or not (private.is_staff() or private.member_company() = p_company) then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  select m.email, (m.company_id is null) into v_email, v_staff from members m where m.id = auth.uid();

  insert into activity_log (company_id, actor_id, actor_email, is_staff, entity_type, action, after)
  values (p_company, auth.uid(), v_email, coalesce(v_staff, false), 'op_event', p_action, p_details);
end $$;

revoke execute on function public.op_log_event(uuid, text, jsonb) from public, anon;
grant execute on function public.op_log_event(uuid, text, jsonb) to authenticated;

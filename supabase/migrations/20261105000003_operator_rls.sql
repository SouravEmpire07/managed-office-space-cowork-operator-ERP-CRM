-- Operator dashboard: RLS policies and grants for every op_* table (spec 5.3).
-- Mirrors v2's landmarks policies minus the anon read: no op_* table is readable by anon.
-- Explicit grants (default privileges would hand anon full DML, which RLS alone would deny).

do $$
declare t text;
begin
  foreach t in array array[
    'op_buildings', 'op_floors', 'op_clients', 'op_agreements', 'op_allocations',
    'op_leases', 'op_operating_costs', 'op_client_charges', 'op_documents', 'op_import_log'
  ] loop
    execute format('alter table public.%I enable row level security', t);

    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);

    execute format('drop policy if exists %I on public.%I', t || '_member_read', t);
    execute format(
      'create policy %I on public.%I for select to authenticated
         using (private.is_staff() or company_id = private.member_company())',
      t || '_member_read', t);

    execute format('drop policy if exists %I on public.%I', t || '_owner_all', t);
    execute format(
      'create policy %I on public.%I for all to authenticated
         using (private.is_staff() or private.is_owner_of(company_id))
         with check (private.is_staff() or private.is_owner_of(company_id))',
      t || '_owner_all', t);
  end loop;
end $$;

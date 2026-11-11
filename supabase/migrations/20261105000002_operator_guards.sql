-- Operator dashboard: company_id inheritance and cross-tenant floor guard (spec 5.2).
-- Invoker-rights (like private.inherit_company_from_project): RLS hides another tenant's
-- rows, so a foreign floor's company looks up as NULL; compare with `is distinct from`.

create or replace function private.op_company_from_building()
returns trigger language plpgsql
set search_path = public, private, pg_temp
as $$
begin
  select b.company_id into new.company_id from op_buildings b where b.id = new.building_id;
  return new;
end $$;

create or replace function private.op_company_from_client()
returns trigger language plpgsql
set search_path = public, private, pg_temp
as $$
begin
  select c.company_id into new.company_id from op_clients c where c.id = new.client_id;
  return new;
end $$;

create or replace function private.op_company_from_agreement()
returns trigger language plpgsql
set search_path = public, private, pg_temp
as $$
declare
  floor_company uuid;
begin
  select a.company_id into new.company_id from op_agreements a where a.id = new.agreement_id;
  select f.company_id into floor_company from op_floors f where f.id = new.floor_id;
  if floor_company is distinct from new.company_id then
    raise exception 'op:cross_tenant_floor' using errcode = 'P0001';
  end if;
  return new;
end $$;

create trigger op_floors_company before insert or update on op_floors
  for each row execute function private.op_company_from_building();
create trigger op_leases_company before insert or update on op_leases
  for each row execute function private.op_company_from_building();
create trigger op_operating_costs_company before insert or update on op_operating_costs
  for each row execute function private.op_company_from_building();
create trigger op_documents_company before insert or update on op_documents
  for each row execute function private.op_company_from_building();
create trigger op_agreements_company before insert or update on op_agreements
  for each row execute function private.op_company_from_client();
create trigger op_allocations_company before insert or update on op_allocations
  for each row execute function private.op_company_from_agreement();
create trigger op_client_charges_company before insert or update on op_client_charges
  for each row execute function private.op_company_from_agreement();

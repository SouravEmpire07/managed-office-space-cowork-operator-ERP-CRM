-- Operator dashboard hardening (final review).
-- 1. op_import_log is append-only history: owners/staff may add rows, nobody authenticated may edit or remove them.
-- 2. committed_by / uploaded_by are stamped from the session, never taken from the client.

-- ── op_import_log: insert-only for authenticated ─────────────────────────────
drop policy if exists op_import_log_owner_all on public.op_import_log;
drop policy if exists op_import_log_owner_insert on public.op_import_log;
create policy op_import_log_owner_insert on public.op_import_log
  for insert to authenticated
  with check (private.is_staff() or private.is_owner_of(company_id));

revoke update, delete on public.op_import_log from authenticated;

-- ── stamp the acting member ──────────────────────────────────────────────────
-- members.id is the auth user id. Staff and the service role have no member row (or no session),
-- so the stamp is NULL for them instead of a foreign-key error.
create or replace function private.op_stamp_committed_by()
returns trigger language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.committed_by := (select m.id from public.members m where m.id = auth.uid());
  return new;
end $$;

create or replace function private.op_stamp_uploaded_by()
returns trigger language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.uploaded_by := (select m.id from public.members m where m.id = auth.uid());
  return new;
end $$;

revoke execute on function private.op_stamp_committed_by() from public, anon;
revoke execute on function private.op_stamp_uploaded_by() from public, anon;
grant execute on function private.op_stamp_committed_by() to authenticated;
grant execute on function private.op_stamp_uploaded_by() to authenticated;

drop trigger if exists op_import_log_stamp on public.op_import_log;
create trigger op_import_log_stamp before insert on public.op_import_log
  for each row execute function private.op_stamp_committed_by();

drop trigger if exists op_documents_stamp on public.op_documents;
create trigger op_documents_stamp before insert on public.op_documents
  for each row execute function private.op_stamp_uploaded_by();

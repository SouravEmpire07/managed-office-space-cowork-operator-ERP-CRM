-- Workspace documents: a row may only point at an object inside its own building's folder.
--
-- The document route signs and removes `storage_path` with the service role, so a forged path
-- ('<other company>/…') would read or delete another tenant's private object. The CHECK runs
-- after the BEFORE trigger has set company_id, so it compares against the row's real company.
alter table op_documents
  add constraint op_documents_storage_path_scope check (
    storage_path ~ ('^' || company_id::text || '/operator/buildings/' || building_id::text || '/[A-Za-z0-9._-]+$')
    and storage_path !~ '(^|/)\.\.?(/|$)'
  );

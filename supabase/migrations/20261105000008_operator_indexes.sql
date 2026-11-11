-- Covering indexes for the op_* foreign keys the performance advisor flagged.
-- company_id FKs make the company-delete cascade and tenant-filtered reads scan otherwise.
create index if not exists op_allocations_company_idx      on public.op_allocations (company_id);
create index if not exists op_client_charges_company_idx   on public.op_client_charges (company_id);
create index if not exists op_documents_company_idx        on public.op_documents (company_id);
create index if not exists op_documents_uploaded_by_idx    on public.op_documents (uploaded_by);
create index if not exists op_import_log_committed_by_idx  on public.op_import_log (committed_by);
create index if not exists op_leases_company_idx           on public.op_leases (company_id);
create index if not exists op_operating_costs_company_idx  on public.op_operating_costs (company_id);

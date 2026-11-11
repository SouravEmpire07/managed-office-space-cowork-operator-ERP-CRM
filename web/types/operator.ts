/**
 * Types for the Workspace (Operator Dashboard) module.
 *
 * Workspace does NOT use this app's v1 tables (`archive` schema, `types/database.ts`).
 * It reads the `public` schema: its own `op_*` tables plus the three v2 tables that
 * decide who may open it (`members`, `companies`, `company_subscriptions`) and the
 * audit log. Hand-authored to mirror supabase/migrations/20261105*_operator_*.sql.
 * Row shapes are exact, Insert/Update are permissive.
 */

export type Json = string | number | boolean | null | { [k: string]: Json | undefined } | Json[];

/** `public.companies`: only the columns Workspace reads. */
export type Company = { id: string; slug: string; name: string };

/** `public.members`: the signed-in person, as the op_* row-level security sees them. */
export type Member = {
  id: string; company_id: string | null; email: string; full_name: string | null;
  is_owner: boolean; is_active: boolean;
};

/** `public.company_subscriptions`: only the columns Workspace reads. */
export type CompanySubscription = {
  company_id: string;
  status: 'active' | 'suspended' | 'deleted';
  /** The Workspace add-on switch. */
  operator_enabled: boolean;
};

export type ActivityLog = {
  id: string; company_id: string | null; actor_id: string | null;
  actor_email: string | null; is_staff: boolean;
  entity_type: string; entity_id: string | null; action: string;
  before: Json | null; after: Json | null; created_at: string;
};

// UI names: op_clients are "Clients", op_leases are "Landlord leases".

export type OpStage = 'prospect' | 'site_visit' | 'loi' | 'term_signed' | 'agreement_signed';
export type OpBilling = 'monthly' | 'quarterly';
export type OpDocCategory =
  | 'Lease agreement' | 'Fact sheet' | 'Floor plan' | 'Occupancy certificate'
  | 'Parking agreement' | 'Invoice' | 'Photo' | 'Other';

type OpBase = { id: string; company_id: string; created_at: string; updated_at: string };

export type OpBuilding = OpBase & {
  code: string; name: string; city: string; region: string | null; micro_market: string | null;
  address: string | null; handover_rent: number | null; current_rent: number | null;
  lockin_end: string | null; lockin_status: string | null; total_area: number | null;
  total_seats: number | null; avg_price: number | null; target_price: number | null;
  current_revenue: number | null; parking_slots: number | null; parking_cost: number | null;
  parking_revenue: number | null;
};
export type OpFloor = OpBase & {
  building_id: string; label: string; level: number | null; type: string | null; leasable: boolean;
  total_seats: number | null; rentable_seats: number | null; target_seats: number | null;
  chargeable_area: number | null; carpet_area: number | null;
};
export type OpClient = OpBase & { name: string; alias: string; industry: string | null };
export type OpAgreement = OpBase & {
  client_id: string; stage: OpStage; manager: string | null; signed_date: string | null;
  start_date: string; end_date: string | null; workstations: number; price_per_ws: number | null;
  billing: OpBilling | null; lockin_months: number | null; notice_months: number | null;
  deposit: number | null; broker: string | null; broker_pct: number | null;
  escalation_pct: number | null; capacity_override_reason: string | null;
};
export type OpAllocation = OpBase & {
  agreement_id: string; floor_id: string; workstations: number; start_date: string; end_date: string | null;
};
export type OpLease = OpBase & {
  building_id: string; landlord: string; start_date: string; end_date: string | null;
  lockin_months: number | null; notice_months: number | null; rent: number | null; cam: number | null;
  escalation_pct: number | null;
};
export type OpOperatingCost = OpBase & {
  building_id: string; category: string; description: string | null; amount: number | null;
  start_date: string; end_date: string | null;
};
export type OpClientCharge = OpBase & {
  agreement_id: string; floor_id: string; category: string; description: string | null;
  amount: number | null; start_date: string; end_date: string | null;
};
export type OpDocument = OpBase & {
  building_id: string; file_name: string; size_bytes: number | null; mime: string | null;
  category: OpDocCategory; storage_path: string;
  /** True once values scanned from this file were used to fill the building. */
  scanned: boolean; uploaded_by: string | null;
};
export type OpImportLog = OpBase & {
  file_name: string; file_sha256: string; stage: OpStage; rows_ready: number; rows_warning: number;
  rows_error: number; rows_committed: number; committed_by: string | null; committed_at: string;
};

export type OpTable =
  | 'op_buildings' | 'op_floors' | 'op_clients' | 'op_agreements' | 'op_allocations'
  | 'op_leases' | 'op_operating_costs' | 'op_client_charges' | 'op_documents' | 'op_import_log';

type Tbl<R> = { Row: R; Insert: Partial<R>; Update: Partial<R>; Relationships: [] };

export type Database = {
  __InternalSupabase: { PostgrestVersion: '14.5' };
  public: {
    Tables: {
      companies: Tbl<Company>;
      company_subscriptions: Tbl<CompanySubscription>;
      members: Tbl<Member>;
      activity_log: Tbl<ActivityLog>;
      op_buildings: Tbl<OpBuilding>;
      op_floors: Tbl<OpFloor>;
      op_clients: Tbl<OpClient>;
      op_agreements: Tbl<OpAgreement>;
      op_allocations: Tbl<OpAllocation>;
      op_leases: Tbl<OpLease>;
      op_operating_costs: Tbl<OpOperatingCost>;
      op_client_charges: Tbl<OpClientCharge>;
      op_documents: Tbl<OpDocument>;
      op_import_log: Tbl<OpImportLog>;
    };
    Views: { [_ in never]: never };
    Functions: {
      op_log_event: { Args: { p_company: string; p_action: string; p_details: Json }; Returns: undefined };
      op_commit_import: { Args: { p_company: string; p_stage: string; p_rows: Json; p_file: Json }; Returns: Json };
      op_save_agreement: { Args: { p_agreement: Json; p_allocations: Json; p_override_reason: string }; Returns: string };
    };
    Enums: { [_ in never]: never };
    CompositeTypes: { [_ in never]: never };
  };
};

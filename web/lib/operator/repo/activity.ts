import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database, Json } from '@/types/operator';

/**
 * Repository: Workspace entries of `activity_log` (written by the op_audit trigger and
 * op_log_event). The lifecycle cron writes entity_type 'company' rows to the same table,
 * so only `op_%` entity types are read. Filtered by company explicitly (staff see all).
 */

type Db = SupabaseClient<Database>;

export type ActivityEntry = {
  at: string;
  who: string | null;
  action: string;
  entity: string;
  changed: string[];
};

export const ACTIVITY_PAGE = 50;

const ENTITY_LABEL: Record<string, string> = {
  op_buildings: 'Building', op_floors: 'Floor', op_clients: 'Client', op_agreements: 'Agreement',
  op_allocations: 'Seat allocation', op_leases: 'Landlord lease', op_operating_costs: 'Operating cost',
  op_client_charges: 'Charge', op_documents: 'Document', op_event: 'Event',
};

/** Keys whose values differ between two row images (ignoring bookkeeping columns). */
export function changedKeys(before: Json | null, after: Json | null): string[] {
  const b = (before && typeof before === 'object' && !Array.isArray(before) ? before : {}) as Record<string, unknown>;
  const a = (after && typeof after === 'object' && !Array.isArray(after) ? after : {}) as Record<string, unknown>;
  const skip = new Set(['updated_at', 'created_at', 'id', 'company_id']);
  return [...new Set([...Object.keys(b), ...Object.keys(a)])]
    .filter((k) => !skip.has(k) && JSON.stringify(b[k]) !== JSON.stringify(a[k]))
    .sort();
}

export async function listActivity(db: Db, companyId: string, page: number): Promise<ActivityEntry[]> {
  const from = Math.max(0, page) * ACTIVITY_PAGE;
  const { data, error } = await db
    .from('activity_log')
    .select('created_at, actor_email, action, entity_type, before, after')
    .eq('company_id', companyId)
    .like('entity_type', 'op\\_%')
    .order('created_at', { ascending: false })
    .range(from, from + ACTIVITY_PAGE - 1);
  if (error) throw new Error(`activity_log: ${error.message}`);
  return (data ?? []).map((r) => ({
    at: r.created_at,
    who: r.actor_email,
    action: r.action,
    entity: ENTITY_LABEL[r.entity_type] ?? r.entity_type,
    changed: r.action === 'update' ? changedKeys(r.before as Json, r.after as Json) : [],
  }));
}

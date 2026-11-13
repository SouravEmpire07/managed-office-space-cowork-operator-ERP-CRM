import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database, Json, OpTable } from '@/types/operator';
import type { ImportRow } from '../domain/import';
import type { Stage } from '../domain/types';
import type { AgreementInput, AllocationInput } from '../domain/validate';

/**
 * Repository layer: the ONLY place Workspace code calls Postgres functions, and the one
 * place database errors are turned into sentences a person can act on.
 */

type Db = SupabaseClient<Database>;

/**
 * Records a non-row event (an export, an import summary) in `activity_log` via
 * `op_log_event`. Best effort: returns false instead of throwing, because a failed
 * audit line must never block the user's export. Row changes are audited separately
 * by the database trigger and cannot be skipped.
 */
export async function logEvent(db: Db, companyId: string, action: string, details: Json): Promise<boolean> {
  try {
    const { error } = await db.rpc('op_log_event', { p_company: companyId, p_action: action, p_details: details });
    return !error;
  } catch {
    return false;
  }
}

/** A message under a form field, with what to do about it. `field: '_'` = the form as a whole. */
export type FieldProblem = { field: string; message: string; fix: string };

type PgError = { code?: string; message: string; details?: string; hint?: string };

const TOAST = 'Something went wrong — nothing was saved.';
/** PostgREST rejects the request with an expired access token (idle tab / laptop sleep). */
const SESSION_EXPIRED = 'Your sign-in expired — nothing was saved. Refresh the page and save again.';
/** supabase-js returns a code-less error when fetch itself fails (offline, DNS, server down). */
const UNREACHABLE = 'Could not reach the database — nothing was saved. Check your connection and try again.';

/** What blocks a delete, by the referencing foreign key. The message names the block; the fix names the action. */
const BLOCKER = (message: string, fix: string): FieldProblem => ({ field: '_', message, fix });
const BLOCKED_BY: Record<string, FieldProblem> = {
  op_floors_building_id_fkey: BLOCKER('This building still has floors — delete them first.', 'Open the Floors tab to remove them.'),
  op_leases_building_id_fkey: BLOCKER('This building still has a landlord lease — delete it first.', 'Open the Landlord lease tab to remove it.'),
  op_operating_costs_building_id_fkey: BLOCKER('This building still has operating costs — delete them first.', 'Open the Operating costs tab to remove them.'),
  op_documents_building_id_fkey: BLOCKER('This building still has documents — delete them first.', 'Remove its documents, then try again.'),
  op_allocations_floor_id_fkey: BLOCKER('This floor still has seats allocated — remove them first.', 'Change the seats on the agreements that use it.'),
  op_client_charges_floor_id_fkey: BLOCKER('This floor still has charges — delete them first.', 'Charges are listed on each agreement page.'),
  op_agreements_client_id_fkey: BLOCKER('This client still has agreements — delete them first.', 'Open each agreement and delete it.'),
};

/** Fallback when the error text names no constraint: the table's most likely blocker. */
const BLOCKED_DELETE: Partial<Record<OpTable, FieldProblem>> = {
  op_buildings: BLOCKED_BY.op_floors_building_id_fkey,
  op_clients: BLOCKED_BY.op_agreements_client_id_fkey,
  op_floors: BLOCKED_BY.op_allocations_floor_id_fkey,
};

const DUPLICATE_FIELD: Partial<Record<OpTable, [string, string]>> = {
  op_buildings: ['code', 'Another building already uses this code.'],
  op_clients: ['alias', 'Another client already uses this code.'],
  op_floors: ['label', 'This building already has that floor.'],
};

/** Guard-trigger errors arrive as a bare `op:<name>` message (no detail, no hint). */
const GUARD: Record<string, FieldProblem> = {
  'op:cross_tenant_floor': {
    field: 'alloc', message: 'A floor in this agreement belongs to a different company.', fix: 'Pick a floor from the list.',
  },
};

const NONNEG: FieldProblem = { field: '_', message: 'An amount or count is negative.', fix: 'Use zero or more.' };

/** CHECK violations by constraint name → the form field that caused them (keys match the forms). */
const CHECK_FIELD: Record<string, FieldProblem> = {
  op_documents_storage_path_scope: BLOCKER('That file could not be stored in this building.', 'Try adding it again.'),
  op_buildings_code_format: { field: 'code', message: 'Use 2–10 letters or digits.', fix: 'Capitals and digits only.' },
  op_buildings_lockin_status: { field: 'lockinStatus', message: 'Lock-in status is not one of the options.', fix: 'Pick from the list.' },
  op_buildings_amounts_nonneg: NONNEG,
  op_floors_label_format: { field: 'label', message: 'Use a number, G or B.', fix: 'For example 3, G, B or 2B.' },
  op_floors_type: { field: 'type', message: 'Floor type is not one of the options.', fix: 'Pick from the list.' },
  op_floors_rentable_le_total: { field: 'rentable', message: 'Billable seats cannot be more than total seats.', fix: 'Lower the rental seats or raise the total.' },
  op_floors_carpet_le_chargeable: { field: 'carpet', message: 'Carpet area cannot be more than chargeable area.', fix: 'Check both areas.' },
  op_floors_amounts_nonneg: NONNEG,
  op_clients_alias_format: { field: 'alias', message: 'Use 2–6 letters or digits.', fix: 'Capitals and digits only.' },
  op_leases_dates_ordered: { field: 'end', message: 'End date is before start date.', fix: 'Move the end date later.' },
  op_leases_amounts_nonneg: NONNEG,
  op_operating_costs_dates_ordered: { field: 'end', message: 'End date is before start date.', fix: 'Move the end date later.' },
  op_operating_costs_amount_nonneg: { field: 'amount', message: 'Amount cannot be negative.', fix: 'Use zero or more.' },
  op_client_charges_dates_ordered: { field: 'end', message: 'End date is before start date.', fix: 'Move the end date later.' },
  op_client_charges_amount_nonneg: { field: 'amount', message: 'Amount cannot be negative.', fix: 'Use zero or more.' },
};

/**
 * `action: 'save'` (insert/update) stops a foreign-key error being reported as a blocked
 * delete; leave it out for deletes.
 */
export function mapPgError(e: PgError, table?: OpTable, action?: 'save' | 'delete'): FieldProblem | { toast: string } {
  if (e.code === 'P0001') {
    if (e.details) return { field: e.details, message: e.message, fix: e.hint ?? '' };
    const g = GUARD[e.message];
    if (g) return g;
  }
  if (e.code === '23503' && action !== 'save') {
    const named = /foreign key constraint "([^"]+)"/.exec(e.message);
    if (named && BLOCKED_BY[named[1]]) return BLOCKED_BY[named[1]];
    if (table && BLOCKED_DELETE[table]) return BLOCKED_DELETE[table]!;
  }
  if (e.code === '23514') {
    const hit = /check constraint "([^"]+)"/.exec(e.message);
    if (hit && CHECK_FIELD[hit[1]]) return CHECK_FIELD[hit[1]];
  }
  if (e.code === '23505' && table && DUPLICATE_FIELD[table]) {
    const [field, message] = DUPLICATE_FIELD[table]!;
    return { field, message, fix: 'Use a different value.' };
  }
  // A column the app writes is missing from the database: a migration has not been applied yet.
  if (e.code === 'PGRST204' || e.code === '42703') {
    console.error('[workspace] database schema is behind the app', table, e);
    return { toast: 'The database needs an update before this can be saved — nothing was saved. Ask an admin to apply the latest migration.' };
  }
  if (e.code === 'PGRST303' || e.code === 'PGRST301' || /JWT expired/i.test(e.message)) {
    return { toast: SESSION_EXPIRED };
  }
  if (!e.code && /failed to fetch|fetch failed|networkerror|load failed/i.test(e.message)) {
    return { toast: UNREACHABLE };
  }
  // Unrecognised: keep the user-facing message generic, but never throw the cause away —
  // without this line a failed save is undiagnosable (it only ever said "Something went wrong").
  console.error('[workspace] unmapped database error', table, e);
  return { toast: TOAST };
}

/**
 * Saves an agreement and replaces its seat allocations in ONE transaction
 * (`op_save_agreement`). Pass `id` inside `agreement` to edit. Returns the id, or the
 * problem to show under a field. An unexpected failure comes back as a form-level
 * problem (`field: '_'`) so callers have one shape to render.
 */
export async function saveAgreement(
  db: Db,
  agreement: AgreementInput & { id?: string },
  allocations: AllocationInput[],
  overrideReason: string,
): Promise<{ id: string } | { problem: FieldProblem }> {
  const a = agreement;
  const { data, error } = await db.rpc('op_save_agreement', {
    p_agreement: {
      id: a.id ?? null, client_id: a.clientId, stage: a.stage, manager: a.manager, signed_date: a.signedDate,
      start_date: a.startDate, end_date: a.endDate, workstations: a.workstations, price_per_ws: a.pricePerWs,
      billing: a.billing, lockin_months: a.lockinMonths, notice_months: a.noticeMonths, deposit: a.deposit,
      broker: a.broker, broker_pct: a.brokerPct, escalation_pct: a.escalationPct,
    },
    p_allocations: allocations.map((r) => ({
      floor_id: r.floorId, workstations: r.workstations, start_date: r.startDate || null, end_date: r.endDate || null,
    })),
    p_override_reason: overrideReason,
  });
  if (error || !data) {
    const m = mapPgError(error ?? { message: 'empty' }, 'op_agreements');
    return { problem: 'toast' in m ? { field: '_', message: m.toast, fix: 'Try again.' } : m };
  }
  return { id: data };
}

export type ImportFile = { name: string; sha256: string; ready: number; warning: number; error: number };
export type ImportResult = { committed: number[]; skipped: { excel: number; message: string }[]; agreements: number; clients: number };

/**
 * Commits a previewed import (`op_commit_import`). The database re-validates every row against
 * the data as it is now, skips the ones that fail (reported with their Excel row) and commits
 * the rest in one transaction. `rows` should be the previewed rows that are not errors.
 */
export async function commitImport(
  db: Db,
  companyId: string,
  stage: Stage,
  rows: ImportRow[],
  file: ImportFile,
): Promise<{ result: ImportResult } | { problem: FieldProblem }> {
  const payload = rows.map((r) => ({
    excel: r.excel,
    code: String(r.raw.code ?? ''), floor: String(r.raw.floor ?? ''), alias: r.parsed.alias, name: r.parsed.name,
    industry: r.parsed.industry,
    workstations: typeof r.parsed.workstations === 'number' ? r.parsed.workstations : null,
    price: r.parsed.pricePerWs, billing: r.parsed.billing, signed: r.parsed.signedDate,
    start: r.parsed.startDate === 'bad' ? null : r.parsed.startDate, end: r.parsed.endDate,
    lockin: r.parsed.lockinMonths, notice: r.parsed.noticeMonths, deposit: r.parsed.deposit,
    broker: r.parsed.broker, brokerPct: r.parsed.brokerPct, manager: r.parsed.manager,
  }));
  const { data, error } = await db.rpc('op_commit_import', { p_company: companyId, p_stage: stage, p_rows: payload, p_file: file });
  if (error || !data) {
    const m = mapPgError(error ?? { message: 'empty' });
    return { problem: 'toast' in m ? { field: '_', message: m.toast, fix: 'Try again.' } : m };
  }
  return { result: data as unknown as ImportResult };
}

/** When this exact file (by SHA-256) was last imported into the company, or null. */
export async function lastImportOf(db: Db, companyId: string, sha256: string): Promise<string | null> {
  const { data } = await db
    .from('op_import_log')
    .select('committed_at')
    .eq('company_id', companyId)
    .eq('file_sha256', sha256)
    .order('committed_at', { ascending: false })
    .limit(1);
  return data?.[0]?.committed_at ?? null;
}

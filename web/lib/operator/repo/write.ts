import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database, OpTable } from '@/types/operator';
import { type FieldProblem, mapPgError } from './rpc';

/**
 * Single-row writes through supabase-js (RLS decides who may write; the audit trigger
 * records every change). Every outcome has one of three shapes so forms render them the
 * same way. A write that touches 0 rows is an error: RLS filters a forbidden row out
 * silently, and "nothing happened" must never look like success.
 */
export type WriteResult = { ok: true; id?: string } | { problem: FieldProblem } | { toast: string };

type Row = Record<string, unknown>;
type Db = SupabaseClient<Database>;
type PgError = { code?: string; message: string; details?: string; hint?: string };

/** Table names are dynamic here, so the typed client is used untyped. */
const loose = (db: Db) => db as unknown as SupabaseClient;

const NOT_CHANGED: FieldProblem = {
  field: '_', message: 'Nothing was changed.', fix: 'You may not have permission, or it was already removed. Refresh and try again.',
};

function failure(e: PgError, table: OpTable, action: 'save' | 'delete'): WriteResult {
  const m = mapPgError(e, table, action);
  return 'toast' in m ? { toast: m.toast } : { problem: m };
}

export async function insertRow(db: Db, table: OpTable, row: Row): Promise<WriteResult> {
  const { data, error } = await loose(db).from(table).insert(row).select('id').single();
  if (error) return failure(error, table, 'save');
  return { ok: true, id: (data as { id: string }).id };
}

export async function updateRow(db: Db, table: OpTable, id: string, patch: Row, companyId: string): Promise<WriteResult> {
  const { data, error } = await loose(db).from(table).update(patch).eq('id', id).eq('company_id', companyId).select('id');
  if (error) return failure(error, table, 'save');
  return data && data.length > 0 ? { ok: true, id } : { problem: NOT_CHANGED };
}

export async function deleteRow(db: Db, table: OpTable, id: string, companyId: string): Promise<WriteResult> {
  const { data, error } = await loose(db).from(table).delete().eq('id', id).eq('company_id', companyId).select('id');
  if (error) return failure(error, table, 'delete');
  return data && data.length > 0 ? { ok: true, id } : { problem: NOT_CHANGED };
}

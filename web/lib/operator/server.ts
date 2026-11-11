import { notFound } from 'next/navigation';
import { cache } from 'react';
import { requireMember, type AdminContext } from '@/lib/operator/session';
import { createServerClient } from '@/lib/operator/supabase/server';
import type { Company } from '@/types/operator';
import { todayInKolkata } from './domain/dates';
import type { Snapshot } from './domain/types';
import { hasOperatorFeature } from './feature';
import { type Filters, parseFilters } from './filters';
import { loadSnapshot } from './repo/snapshot';

/**
 * Server-side entry point for every Workspace page (Server Components only).
 *
 * proxy.ts has already checked the admin session. `requireMember()` resolves the
 * `public.members` row that the op_* row-level security is keyed on; this adds the
 * Workspace gates: a company must be in scope, and it must have the add-on.
 * The snapshot is cached per request, so the layout and the page share one load.
 */

export type WorkspaceScope = {
  ctx: AdminContext;
  company: Company;
  canEdit: boolean;
  /** The company's subscription is suspended or deleted: the layout shows a lock, not the pages. */
  paused: boolean;
};

/** Null when staff are not scoped to a company (the page shows "pick a company"). 404 when the add-on is off. */
export const workspaceScope = cache(async (): Promise<WorkspaceScope | null> => {
  const ctx = await requireMember();
  if (!ctx.company) return null;
  const db = await createServerClient();
  const { data } = await db
    .from('company_subscriptions')
    .select('status, operator_enabled')
    .eq('company_id', ctx.company.id)
    .maybeSingle();
  if (!hasOperatorFeature(data)) notFound();
  return {
    ctx, company: ctx.company, canEdit: ctx.isStaff || ctx.member.is_owner,
    // Staff are never locked: they are the ones who un-suspend a company.
    paused: data?.status !== 'active' && !ctx.isStaff,
  };
});

export const workspaceSnapshot = cache(async (companyId: string): Promise<Snapshot> => {
  const db = await createServerClient();
  return loadSnapshot(db, companyId);
});

type SearchParams = Record<string, string | string[] | undefined>;

export type Workspace = WorkspaceScope & { snapshot: Snapshot; filters: Filters; today: string };

/** Everything a Workspace page needs. Null → render the "pick a company" panel. */
export async function loadWorkspace(searchParams: Promise<SearchParams> | SearchParams): Promise<Workspace | null> {
  const scope = await workspaceScope();
  if (!scope) return null;
  const snapshot = await workspaceSnapshot(scope.company.id);
  const today = todayInKolkata();
  const filters = parseFilters(await searchParams, snapshot, today);
  return { ...scope, snapshot, filters, today };
}

export const tabOf = <T extends string>(value: string | string[] | undefined, allowed: readonly T[], fallback: T): T => {
  const v = Array.isArray(value) ? value[0] : value;
  return (allowed as readonly string[]).includes(v ?? '') ? (v as T) : fallback;
};

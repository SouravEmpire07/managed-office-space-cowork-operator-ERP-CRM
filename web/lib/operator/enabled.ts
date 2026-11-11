import { headers } from 'next/headers';
import { adminScopeFromHost } from '@/lib/tenant';
import { hasOperatorFeature } from './feature';
import { createServerClient } from './supabase/server';

/**
 * Whether the admin sidebar should show the Workspace link for this session.
 *
 * Mirrors the gates in `workspaceScope()` but never redirects or 404s, and any error
 * (including a database that does not have the Workspace tables yet) reads as "no":
 * the rest of the admin must render exactly as before.
 */
export async function workspaceEnabled(): Promise<boolean> {
  try {
    const db = await createServerClient();
    const { data: { user } } = await db.auth.getUser();
    if (!user) return false;

    const { data: member } = await db
      .from('members').select('company_id').eq('id', user.id).eq('is_active', true).maybeSingle();
    if (!member) return false;

    let companyId = member.company_id;
    if (!companyId) {
      // Platform staff: the tenant admin host names the company.
      const scope = adminScopeFromHost((await headers()).get('host'));
      if (scope?.type !== 'tenant') return false;
      const { data } = await db.from('companies').select('id').eq('slug', scope.slug).maybeSingle();
      companyId = data?.id ?? null;
    }
    if (!companyId) return false;

    const { data: sub } = await db
      .from('company_subscriptions').select('operator_enabled').eq('company_id', companyId).maybeSingle();
    return hasOperatorFeature(sub);
  } catch {
    return false;
  }
}

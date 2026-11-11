import { headers } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import { adminScopeFromHost } from '@/lib/tenant';
import type { Company, Member } from '@/types/operator';
import { createServerClient } from './supabase/server';

export type AdminContext = {
  member: Member;
  /** The company this session is scoped to. null only for platform staff on the platform host. */
  company: Company | null;
  /** members.company_id IS NULL. */
  isStaff: boolean;
};

/**
 * Who is signed in, as Workspace's row-level security sees them.
 *
 * proxy.ts has already checked the v1 admin (`archive.admins`) before any /admin/*
 * page renders. Workspace data is guarded by a different table, `public.members`,
 * keyed by the same auth user id, so that row is what is resolved here:
 *
 *   no session            → the login page
 *   no active member row  → 404 (this login has no Workspace)
 *   company member        → their own company
 *   platform staff        → the company named by a tenant admin host, else none
 */
export async function requireMember(): Promise<AdminContext> {
  const db = await createServerClient();
  const { data: { user } } = await db.auth.getUser();
  if (!user) redirect('/admin/login');

  const { data: member } = await db
    .from('members')
    .select('id, company_id, email, full_name, is_owner, is_active')
    .eq('id', user.id)
    .eq('is_active', true)
    .maybeSingle();
  if (!member) notFound();

  const isStaff = member.company_id === null;
  let company: Company | null = null;

  if (member.company_id) {
    const { data } = await db
      .from('companies').select('id, slug, name').eq('id', member.company_id).maybeSingle();
    company = data ?? null;
  } else {
    // Staff RLS sees every company, so the HOST scopes them to exactly one.
    const scope = adminScopeFromHost((await headers()).get('host'));
    if (scope?.type === 'tenant') {
      const { data } = await db
        .from('companies').select('id, slug, name').eq('slug', scope.slug).maybeSingle();
      company = data ?? null;
    }
  }

  return { member, company, isStaff };
}

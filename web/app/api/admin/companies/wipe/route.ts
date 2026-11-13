import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { createServerClient as createSessionClient } from '@/lib/supabase/server'
import type { Database } from '@/types/database'
import { V1_SCHEMA } from '@/lib/supabase/schema'

/**
 * Permanently wipe a lapsed tenant. Platform-super-admin only, and ONLY for a
 * company whose subscription the lifecycle job has flagged deletion-due — the
 * wipe is deliberately impossible for a paying (or merely suspended) tenant.
 * The caller must retype the company slug as confirmation.
 *
 * Deletion order matters:
 *  1. admins first — admins.company_id is ON DELETE SET NULL, and a NULL
 *     company_id means PLATFORM SUPER-ADMIN, so letting the company delete
 *     cascade would silently promote the tenant's admins to super. Their auth
 *     users are removed too.
 *  2. leads/bookings by company_id — their FKs are SET NULL; without this the
 *     rows would survive as orphans, breaking the "data is deleted" promise.
 *  3. projects — projects.company_id is ON DELETE RESTRICT, so they must go
 *     before the company row (plots/documents/decorators cascade from here).
 *  4. storage objects under {companyId}/ in every bucket.
 *  5. the company row (cascades subscription, landlords, landmarks, notices).
 */

const BUCKETS = [
  'plot-gallery',
  'thumbnails',
  'plot-360',
  'site-plans',
  'brochures',
  'plot-docs',
  'project-media',
] as const

type ServiceClient = ReturnType<typeof createClient<Database>>

async function listAllPaths(db: ServiceClient, bucket: string, prefix: string): Promise<string[]> {
  const { data: entries } = await db.storage.from(bucket).list(prefix, { limit: 1000 })
  const paths: string[] = []
  for (const entry of entries ?? []) {
    const full = `${prefix}/${entry.name}`
    if (entry.id === null) {
      // folder — recurse
      paths.push(...(await listAllPaths(db, bucket, full)))
    } else {
      paths.push(full)
    }
  }
  return paths
}

export async function POST(request: NextRequest) {
  const sessionClient = await createSessionClient()
  const {
    data: { user },
  } = await sessionClient.auth.getUser()
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })

  const { data: self } = await sessionClient
    .from('admins')
    .select('company_id, is_active')
    .eq('id', user.id)
    .maybeSingle()
  if (!self || !self.is_active || self.company_id !== null) {
    return NextResponse.json({ error: 'forbidden' }, { status: 403 })
  }

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'invalid_request' }, { status: 400 })
  }
  const { company_id, confirm_slug } = body as { company_id?: string; confirm_slug?: string }
  if (!company_id || !confirm_slug) {
    return NextResponse.json({ error: 'invalid_request' }, { status: 400 })
  }

  const db = createClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { db: { schema: V1_SCHEMA }, auth: { autoRefreshToken: false, persistSession: false } },
  )

  const { data: company } = await db
    .from('companies')
    .select('id, slug, name')
    .eq('id', company_id)
    .maybeSingle()
  if (!company) return NextResponse.json({ error: 'not_found' }, { status: 404 })
  if (confirm_slug.trim().toLowerCase() !== company.slug) {
    return NextResponse.json({ error: 'confirm_mismatch' }, { status: 400 })
  }

  const { data: sub } = await db
    .from('company_subscriptions')
    .select('deletion_due_at')
    .eq('company_id', company_id)
    .maybeSingle()
  if (!sub?.deletion_due_at) {
    return NextResponse.json({ error: 'not_deletion_due' }, { status: 409 })
  }

  // 1) Tenant admins (rows + auth users) — see header comment for why first.
  // Abort on ANY failure here: if an admin row survived, deleting the company
  // below would SET NULL its company_id and silently make it a super-admin.
  const { data: tenantAdmins, error: adminsReadErr } = await db
    .from('admins')
    .select('id')
    .eq('company_id', company_id)
  if (adminsReadErr) {
    return NextResponse.json({ error: 'admins_read_failed', detail: adminsReadErr.message }, { status: 500 })
  }
  const { error: adminsDelErr } = await db.from('admins').delete().eq('company_id', company_id)
  if (adminsDelErr) {
    return NextResponse.json({ error: 'admins_delete_failed', detail: adminsDelErr.message }, { status: 500 })
  }
  for (const a of tenantAdmins ?? []) {
    await db.auth.admin.deleteUser(a.id).catch(() => {})
  }

  // 2) Leads and bookings (SET NULL FKs would orphan them otherwise).
  await db.from('site_visit_bookings').delete().eq('company_id', company_id)
  await db.from('callback_leads').delete().eq('company_id', company_id)

  // 3) Projects (RESTRICT — must precede the company row; children cascade).
  const { error: projErr } = await db.from('projects').delete().eq('company_id', company_id)
  if (projErr) {
    return NextResponse.json({ error: 'projects_delete_failed', detail: projErr.message }, { status: 500 })
  }

  // 4) Storage under the tenant prefix, every bucket.
  let filesRemoved = 0
  for (const bucket of BUCKETS) {
    const paths = await listAllPaths(db, bucket, company_id)
    for (let i = 0; i < paths.length; i += 100) {
      const batch = paths.slice(i, i + 100)
      const { error: rmErr } = await db.storage.from(bucket).remove(batch)
      if (!rmErr) filesRemoved += batch.length
    }
  }

  // 5) The company row — cascades subscription, landlords, landmarks, notices.
  // Last guard against the SET NULL → super-admin promotion described above.
  const { count: leftoverAdmins, error: leftoverErr } = await db
    .from('admins')
    .select('id', { count: 'exact', head: true })
    .eq('company_id', company_id)
  if (leftoverErr || (leftoverAdmins ?? 0) > 0) {
    return NextResponse.json({ error: 'admins_still_attached' }, { status: 500 })
  }
  const { error: companyErr } = await db.from('companies').delete().eq('id', company_id)
  if (companyErr) {
    return NextResponse.json({ error: 'company_delete_failed', detail: companyErr.message }, { status: 500 })
  }

  return NextResponse.json({
    ok: true,
    company: company.slug,
    admins_removed: (tenantAdmins ?? []).length,
    files_removed: filesRemoved,
  })
}

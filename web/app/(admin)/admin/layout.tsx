import { notFound } from 'next/navigation'
import { createServerClient } from '@/lib/supabase/server'
import { getAdminScope } from '@/lib/admin-scope'
import AdminSidebar from '@/components/admin/AdminSidebar'
import SuspendedLock from '@/components/admin/SuspendedLock'
import { workspaceEnabled } from '@/lib/operator/enabled'

function billingNotice(
  status: string | undefined,
  periodEnd: string | null | undefined,
): { tone: 'error' | 'warn'; text: string } | null {
  // suspended/canceled never reach here — the layout renders <SuspendedLock /> instead.
  if (status === 'past_due') {
    return { tone: 'error', text: 'A payment is overdue — your site stays live for a few more days, then it will be paused automatically. Please clear it now.' }
  }
  if (status === 'trialing' && periodEnd) {
    const d = new Date(periodEnd).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
    return { tone: 'warn', text: `You're on a free trial ending ${d}.` }
  }
  return null
}

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createServerClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  // Render bare (no sidebar, no admin chrome) for the login/MFA pages and for any
  // non-admin session. proxy.ts handles the redirects; this is defense in depth so
  // the admin shell is never assembled for a non-admin. RLS denies data regardless.
  if (!user) {
    return <>{children}</>
  }

  const { data: admin } = await supabase
    .from('admins')
    .select('id, company_id')
    .eq('id', user.id)
    .eq('is_active', true)
    .maybeSingle()

  if (!admin) {
    return <>{children}</>
  }

  // Company admins see a billing notice when their subscription needs attention.
  // A suspended/canceled subscription LOCKS the dashboard entirely (checked on
  // every request — stronger than a one-time logout; renewing unlocks it).
  // Super-admins (company_id null) manage status per-company on the Companies page.
  let notice: { tone: 'error' | 'warn'; text: string } | null = null
  if (admin.company_id) {
    const { data: sub } = await supabase
      .from('company_subscriptions')
      .select('status, current_period_end')
      .eq('company_id', admin.company_id)
      .maybeSingle()
    if (sub?.status === 'suspended' || sub?.status === 'canceled') {
      const { data: company } = await supabase
        .from('companies')
        .select('name')
        .eq('id', admin.company_id)
        .maybeSingle()
      return <SuspendedLock companyName={company?.name ?? 'your company'} />
    }
    notice = billingNotice(sub?.status, sub?.current_period_end)
  }

  const scope = await getAdminScope()
  // A tenant host whose slug matches no company (typo, or a company renamed in
  // CompanyForm) must 404: every page only filters `if (scope.company)`, so a
  // super-admin would otherwise see ALL tenants' data under the wrong name.
  if (scope.type === 'tenant' && !scope.company) notFound()
  // The Workspace add-on link. False for everyone without it, so the sidebar is unchanged for them.
  const workspace = scope.type === 'tenant' && (await workspaceEnabled())

  return (
    <div className="flex h-screen bg-gray-50 overflow-hidden">
      <AdminSidebar userEmail={user.email ?? ''} mode={scope.type} workspace={workspace} />
      <main className="flex-1 overflow-y-auto">
        {notice && (
          <div
            className={`px-6 py-2.5 text-sm font-medium ${
              notice.tone === 'error'
                ? 'bg-red-50 text-red-700 border-b border-red-100'
                : 'bg-amber-50 text-amber-800 border-b border-amber-100'
            }`}
          >
            {notice.text}
          </div>
        )}
        <div className="max-w-6xl mx-auto px-6 py-8">
          {children}
        </div>
      </main>
    </div>
  )
}

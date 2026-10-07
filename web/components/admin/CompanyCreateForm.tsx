'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { TENANT_ROOT_DOMAIN, isValidCompanySlug } from '@/lib/tenant'

function slugify(text: string) {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
}

const inputClass =
  'w-full px-3 py-2 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-gray-900 focus:border-transparent'

/**
 * Platform-owner-only. Creates the tenant (company + active subscription) and,
 * if an admin email is given, provisions that company's first admin account via
 * /api/admin/companies/provision. The new admin sets their password through the
 * existing /admin/forgot-password flow.
 */
export default function CompanyCreateForm() {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const [slug, setSlug] = useState('')
  const [slugEdited, setSlugEdited] = useState(false)
  const [adminEmail, setAdminEmail] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<{ email: string | null } | null>(null)

  const effectiveSlug = slugEdited ? slug : slugify(name)
  const slugInvalid = effectiveSlug.length > 0 && !isValidCompanySlug(effectiveSlug)

  async function handleCreate() {
    if (!name.trim() || !effectiveSlug || slugInvalid) {
      setError('Enter a company name and a valid, non-reserved subdomain.')
      return
    }
    if (adminEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(adminEmail.trim())) {
      setError('That admin email doesn’t look right.')
      return
    }
    setSaving(true)
    setError(null)
    try {
      const res = await fetch('/api/admin/companies/provision', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          name: name.trim(),
          slug: effectiveSlug,
          admin_email: adminEmail.trim() || undefined,
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        setError(
          data.error === 'slug_taken'
            ? 'That subdomain is already taken.'
            : data.error === 'invalid_company'
              ? 'Company name or subdomain is invalid.'
              : data.error === 'invalid_email'
                ? 'That admin email is invalid.'
                : 'Could not create the company. Please try again.',
        )
        return
      }
      const provisionedEmail = data.admin_provisioned ? adminEmail.trim() : null
      if (adminEmail && !data.admin_provisioned) {
        // Company created, but the admin account wasn't (e.g. email already in use).
        setError('Company created, but the admin account could not be set up (email may already be in use). Add the admin manually.')
      }
      setDone({ email: provisionedEmail })
      setName('')
      setSlug('')
      setSlugEdited(false)
      setAdminEmail('')
      router.refresh()
    } catch {
      setError('Network error. Please try again.')
    } finally {
      setSaving(false)
    }
  }

  if (done) {
    return (
      <div className="mb-8 max-w-2xl bg-green-50 border border-green-200 rounded-lg p-6 space-y-2">
        <h2 className="text-sm font-semibold text-green-800">Company created</h2>
        <p className="text-sm text-green-700">
          The public site is live at its subdomain now.
          {done.email ? (
            <>
              {' '}The admin <span className="font-medium">{done.email}</span> should set their
              password at <span className="font-mono">admin.{TENANT_ROOT_DOMAIN}/admin/forgot-password</span> (enter
              the email → get the code → set a password), then sign in.
            </>
          ) : (
            ' Add an admin account for it whenever you’re ready.'
          )}
        </p>
        <button
          type="button"
          onClick={() => { setDone(null); setOpen(false) }}
          className="mt-2 px-4 py-2 bg-gray-900 text-white text-sm font-medium rounded-md hover:bg-gray-800 transition-colors"
        >
          Done
        </button>
      </div>
    )
  }

  if (!open) {
    return (
      <div className="mb-8">
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="px-4 py-2 bg-gray-900 text-white text-sm font-medium rounded-md hover:bg-gray-800 transition-colors"
        >
          + Add Company
        </button>
      </div>
    )
  }

  return (
    <div className="mb-8 max-w-2xl bg-white rounded-lg border border-gray-200 p-6 space-y-4">
      <div>
        <h2 className="text-sm font-medium text-gray-800">New Company</h2>
        <p className="text-xs text-gray-400">
          The company site goes live at its subdomain immediately. Give an admin email to also
          create their login (they set their own password via “Forgot password”).
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Company Name</label>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Acme Developers"
            className={inputClass}
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Subdomain</label>
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={effectiveSlug}
              onChange={(e) => {
                setSlugEdited(true)
                setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''))
              }}
              className={`${inputClass} font-mono ${slugInvalid ? 'border-red-400' : ''}`}
            />
            <span className="text-xs text-gray-500 font-mono whitespace-nowrap">.{TENANT_ROOT_DOMAIN}</span>
          </div>
          {slugInvalid && <p className="mt-1 text-xs text-red-600">Invalid or reserved subdomain.</p>}
        </div>
      </div>

      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">
          Admin Email{' '}
          <span className="font-normal text-gray-400">— optional; creates their login</span>
        </label>
        <input
          type="email"
          value={adminEmail}
          onChange={(e) => setAdminEmail(e.target.value)}
          placeholder="owner@company.com"
          className={inputClass}
        />
      </div>

      {error && <p className="text-sm text-red-600">{error}</p>}

      <div className="flex gap-3">
        <button
          type="button"
          onClick={handleCreate}
          disabled={saving}
          className="px-4 py-2 bg-gray-900 text-white text-sm font-medium rounded-md hover:bg-gray-800 disabled:opacity-50 transition-colors"
        >
          {saving ? 'Creating…' : 'Create Company'}
        </button>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="px-4 py-2 border border-gray-300 text-gray-700 text-sm font-medium rounded-md hover:bg-gray-50 transition-colors"
        >
          Cancel
        </button>
      </div>
    </div>
  )
}

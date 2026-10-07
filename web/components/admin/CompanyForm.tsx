'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import FileUpload from './FileUpload'
import { createBrowserClient } from '@/lib/supabase/client'
import type { Tables } from '@/types/database'
import { TENANT_ROOT_DOMAIN, isValidCompanySlug } from '@/lib/tenant'

type Company = Tables<'companies'>

interface Props {
  company: Company
  /** Super-admin view lists several companies — show which one this is. */
  showHeader?: boolean
}

const inputClass =
  'w-full px-3 py-2 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-gray-900 focus:border-transparent'

function Field({
  label,
  hint,
  children,
}: {
  label: string
  hint?: string
  children: React.ReactNode
}) {
  return (
    <div>
      <label className="block text-sm font-medium text-gray-700 mb-1">{label}</label>
      {children}
      {hint && <p className="mt-1 text-xs text-gray-400">{hint}</p>}
    </div>
  )
}

export default function CompanyForm({ company, showHeader = false }: Props) {
  const router = useRouter()
  const [name, setName] = useState(company.name)
  const [legalName, setLegalName] = useState(company.legal_name ?? '')
  const [tagline, setTagline] = useState(company.tagline ?? '')
  const [slug, setSlug] = useState(company.slug)
  const [locality, setLocality] = useState(company.locality ?? '')
  const [area, setArea] = useState(company.area ?? '')
  const [region, setRegion] = useState(company.region ?? '')
  const [regionCode, setRegionCode] = useState(company.region_code ?? '')
  const [postalCode, setPostalCode] = useState(company.postal_code ?? '')
  const [logoDark, setLogoDark] = useState<string | null>(company.logo_url)
  const [logoWhite, setLogoWhite] = useState<string | null>(company.logo_white_url)
  const [sublogo, setSublogo] = useState<string | null>(company.sublogo_url)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [toast, setToast] = useState<string | null>(null)

  const slugChanged = slug !== company.slug
  const slugInvalid = slug.length > 0 && !isValidCompanySlug(slug)

  // Append a cache-busting token so replacing a logo at the same storage path
  // is reflected immediately instead of serving the CDN-cached old image.
  const bust = (url: string) => `${url}?v=${Date.now()}`

  async function handleSave() {
    if (slugInvalid || !slug) {
      setError('The subdomain is invalid or reserved. Use lowercase letters, numbers and hyphens.')
      return
    }
    setSaving(true)
    setError(null)
    const supabase = createBrowserClient()
    const { error: err } = await supabase
      .from('companies')
      .update({
        name: name.trim(),
        legal_name: legalName.trim() || null,
        tagline: tagline.trim() || null,
        slug,
        locality: locality.trim() || null,
        area: area.trim() || null,
        region: region.trim() || null,
        region_code: regionCode.trim() || null,
        postal_code: postalCode.trim() || null,
        logo_url: logoDark,
        logo_white_url: logoWhite,
        sublogo_url: sublogo,
      })
      .eq('id', company.id)

    setSaving(false)
    if (err) {
      setError(
        err.message.includes('companies_slug')
          ? 'That subdomain is already taken or not allowed.'
          : err.message,
      )
      return
    }
    setToast('Company saved')
    setTimeout(() => setToast(null), 3000)
    router.refresh()
  }

  return (
    <div className="max-w-2xl space-y-8">
      {showHeader && (
        <div className="pb-2 border-b border-gray-200">
          <h2 className="text-base font-semibold text-gray-900">{company.name}</h2>
          <p className="text-xs text-gray-400 font-mono">{company.slug}.{TENANT_ROOT_DOMAIN}</p>
        </div>
      )}

      <section className="bg-white rounded-lg border border-gray-200 p-6 space-y-4">
        <div>
          <h2 className="text-sm font-medium text-gray-800">Identity</h2>
          <p className="text-xs text-gray-400">Shown across the public site and in search results.</p>
        </div>

        <Field label="Company Name">
          <input type="text" value={name} onChange={(e) => setName(e.target.value)} required className={inputClass} />
        </Field>

        <div className="grid grid-cols-2 gap-3">
          <Field label="Legal / Display Name" hint="e.g. “Acme by Acme Group”. Empty → company name.">
            <input type="text" value={legalName} onChange={(e) => setLegalName(e.target.value)} className={inputClass} />
          </Field>
          <Field label="Tagline" hint="One line used in titles and descriptions.">
            <input type="text" value={tagline} onChange={(e) => setTagline(e.target.value)} className={inputClass} />
          </Field>
        </div>

        <Field label="Subdomain">
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={slug}
              onChange={(e) => setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''))}
              required
              className={`${inputClass} font-mono ${slugInvalid ? 'border-red-400' : ''}`}
              style={{ maxWidth: 220 }}
            />
            <span className="text-sm text-gray-500 font-mono whitespace-nowrap">.{TENANT_ROOT_DOMAIN}</span>
          </div>
          {slugInvalid && (
            <p className="mt-1 text-xs text-red-600">
              Invalid or reserved. Lowercase letters, numbers and hyphens only.
            </p>
          )}
          {slugChanged && !slugInvalid && (
            <p className="mt-1 text-xs text-amber-600">
              Changing the subdomain changes your public URL immediately — links on printed
              brochures and QR codes pointing to {company.slug}.{TENANT_ROOT_DOMAIN} will stop working.
            </p>
          )}
          {!slugChanged && (
            <p className="mt-1 text-xs text-gray-400">
              Your public site: <span className="font-medium font-mono">https://{slug || '…'}.{TENANT_ROOT_DOMAIN}</span>
            </p>
          )}
        </Field>
      </section>

      <section className="bg-white rounded-lg border border-gray-200 p-6 space-y-4">
        <div>
          <h2 className="text-sm font-medium text-gray-800">Location</h2>
          <p className="text-xs text-gray-400">Used in page titles, descriptions and search snippets.</p>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Locality" hint="e.g. Chikkaballapur">
            <input type="text" value={locality} onChange={(e) => setLocality(e.target.value)} className={inputClass} />
          </Field>
          <Field label="Area" hint="e.g. North Bengaluru">
            <input type="text" value={area} onChange={(e) => setArea(e.target.value)} className={inputClass} />
          </Field>
          <Field label="State" hint="e.g. Karnataka">
            <input type="text" value={region} onChange={(e) => setRegion(e.target.value)} className={inputClass} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="State Code" hint="e.g. KA">
              <input type="text" value={regionCode} onChange={(e) => setRegionCode(e.target.value.toUpperCase())} maxLength={3} className={inputClass} />
            </Field>
            <Field label="PIN Code">
              <input type="text" value={postalCode} onChange={(e) => setPostalCode(e.target.value.replace(/\D/g, ''))} maxLength={6} className={inputClass} />
            </Field>
          </div>
        </div>
      </section>

      <section className="bg-white rounded-lg border border-gray-200 p-6 space-y-3">
        <div>
          <h2 className="text-sm font-medium text-gray-800">Company Logo</h2>
          <p className="text-xs text-gray-400">Dark mark for light backgrounds (headers, map top bar).</p>
        </div>
        {logoDark && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={logoDark} alt="Company logo" className="h-12 w-auto object-contain bg-gray-50 border border-gray-200 rounded px-3 py-2" />
        )}
        <FileUpload
        companyId={company.id}
          label=""
          bucket="project-media"
          storagePath={`branding/company-logo.png`}
          accept="image/*"
          onUpload={(url) => setLogoDark(bust(url))}
        />
      </section>

      <section className="bg-white rounded-lg border border-gray-200 p-6 space-y-3">
        <div>
          <h2 className="text-sm font-medium text-gray-800">Company Logo — White / Mono</h2>
          <p className="text-xs text-gray-400">Light mark for dark backgrounds and the colored map pin.</p>
        </div>
        {logoWhite && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={logoWhite} alt="Company logo (white)" className="h-12 w-auto object-contain bg-gray-800 border border-gray-700 rounded px-3 py-2" />
        )}
        <FileUpload
        companyId={company.id}
          label=""
          bucket="project-media"
          storagePath={`branding/company-logo-white.png`}
          accept="image/*"
          onUpload={(url) => setLogoWhite(bust(url))}
        />
      </section>

      <section className="bg-white rounded-lg border border-gray-200 p-6 space-y-3">
        <div>
          <h2 className="text-sm font-medium text-gray-800">Sublogo</h2>
          <p className="text-xs text-gray-400">Shown in the lockup. Leave empty to use the text fallback.</p>
        </div>
        {sublogo && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={sublogo} alt="Sublogo" className="h-10 w-auto object-contain bg-gray-50 border border-gray-200 rounded px-3 py-2" />
        )}
        <FileUpload
        companyId={company.id}
          label=""
          bucket="project-media"
          storagePath={`branding/sublogo.png`}
          accept="image/*"
          onUpload={(url) => setSublogo(bust(url))}
        />
      </section>

      {error && <p className="text-sm text-red-600">{error}</p>}

      <div className="flex gap-3">
        <button
          type="button"
          onClick={handleSave}
          disabled={saving}
          className="px-5 py-2 bg-gray-900 text-white text-sm font-medium rounded-md hover:bg-gray-800 disabled:opacity-50 transition-colors"
        >
          {saving ? 'Saving…' : 'Save Company'}
        </button>
      </div>

      {toast && (
        <div className="fixed bottom-6 right-6 z-50 px-4 py-3 rounded-lg text-sm text-white bg-gray-900 shadow-lg">
          {toast}
        </div>
      )}
    </div>
  )
}

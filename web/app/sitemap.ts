import type { MetadataRoute } from 'next'
import { createStaticClient } from '@/lib/supabase/server'
import { isCompanyActive } from '@/lib/company'
import { MARKETING_ORIGIN } from '@/lib/seo/site'
import { headers } from 'next/headers'
import { companyOrigin, companySlugFromHost, isMarketingHost } from '@/lib/tenant'

// Regenerate the sitemap hourly so newly published projects/plots and status
// changes surface to crawlers without a redeploy. Uses the cookie-free static
// client (RLS still applies — only published rows are visible).
//
// Multi-tenant note: this one file is served on EVERY host (/sitemap.xml
// bypasses the tenant proxy), so it reads the Host and lists ONLY that host's
// own pages. A sitemap listing other domains' URLs is invalid and made Google
// associate the BookSFT site with NAVA's pages.
export const revalidate = 3600

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const now = new Date()
  const host = (await headers()).get('host')

  if (isMarketingHost(host)) {
    return [{ url: `${MARKETING_ORIGIN}/`, lastModified: now, changeFrequency: 'weekly', priority: 1 }]
  }

  const hostSlug = companySlugFromHost(host)
  const routes: MetadataRoute.Sitemap = []

  try {
    const supabase = createStaticClient()
    const { data: companies } = await supabase.from('companies').select('id, slug').eq('slug', hostSlug)

    for (const company of companies ?? []) {
      // Suspended/canceled tenants: keep their URLs out of every sitemap.
      if (!(await isCompanyActive(company.id))) continue
      const origin = companyOrigin(company.slug)
      const abs = (path: string) => `${origin}${path}`

      routes.push(
        { url: abs('/'), lastModified: now, changeFrequency: 'daily', priority: 1 },
        { url: abs('/map'), lastModified: now, changeFrequency: 'daily', priority: 0.9 },
        { url: abs('/book'), lastModified: now, changeFrequency: 'monthly', priority: 0.7 },
      )

      const { data: projects } = await supabase
        .from('projects')
        .select('slug, created_at, plots(plot_identifier, status)')
        .eq('company_id', company.id)
        .eq('is_published', true)

      for (const p of projects ?? []) {
        const lastModified = p.created_at ? new Date(p.created_at) : now
        routes.push(
          { url: abs(`/${p.slug}`), lastModified, changeFrequency: 'weekly', priority: 0.9 },
          { url: abs(`/${p.slug}/plan`), lastModified, changeFrequency: 'daily', priority: 0.8 },
          { url: abs(`/${p.slug}/documents`), lastModified, changeFrequency: 'monthly', priority: 0.6 },
        )
        const plots = (p.plots ?? []) as Array<{ plot_identifier: string; status: string }>
        for (const pl of plots) {
          // Skip internally-blocked plots; surface available + booked (each is a
          // real, unique page good for long-tail "plot <id> <project>" queries).
          if (pl.status === 'blocked' || !pl.plot_identifier) continue
          routes.push({
            url: abs(`/${p.slug}/plot/${encodeURIComponent(pl.plot_identifier)}`),
            lastModified: now,
            changeFrequency: 'weekly',
            priority: pl.status === 'available' ? 0.8 : 0.5,
          })
        }
      }
    }
  } catch {
    // If Supabase is unreachable at generation time, emit at least this
    // host's own static routes rather than failing the whole sitemap.
    if (routes.length === 0) {
      routes.push(
        { url: `${companyOrigin(hostSlug)}/`, lastModified: now, changeFrequency: 'daily', priority: 1 },
        { url: `${companyOrigin(hostSlug)}/map`, lastModified: now, changeFrequency: 'daily', priority: 0.9 },
        { url: `${companyOrigin(hostSlug)}/book`, lastModified: now, changeFrequency: 'monthly', priority: 0.7 },
      )
    }
  }

  return routes
}

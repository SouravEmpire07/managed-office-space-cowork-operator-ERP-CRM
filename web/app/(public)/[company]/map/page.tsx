import type { Metadata } from 'next'
import { createStaticClient } from '@/lib/supabase/server'
import { notFound } from 'next/navigation'
import MaplibreMapClient from '@/components/map/MaplibreMapClient'
import type { MapProject, Landmark } from '@/components/map/MaplibreMap'
import { getCompanyBySlug, companyLogos } from '@/lib/company'
import { JsonLd } from '@/components/seo/JsonLd'
import { jsonLdGraph, itemListJsonLd } from '@/lib/seo/jsonld'
import { buildMetadata } from '@/lib/seo/metadata'
import { tenantSeoFor, locationLabel, formatINR, srOnly } from '@/lib/seo/site'

// ISR: topbar counts refresh every 30s; live data (panel, plots) is fetched
// client-side on interaction, so it is always fresh regardless of this cache.
// The ?project= param is read client-side (useSearchParams) to keep this cacheable.
// Empty generateStaticParams is required — without it `revalidate` is ignored
// and the route renders dynamically per request.
export const revalidate = 30

export function generateStaticParams() {
  return []
}

interface Params {
  company: string
}

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { company: companySlug } = await params
  const company = await getCompanyBySlug(companySlug)
  if (!company) return { title: 'Not found', robots: { index: false, follow: false } }

  const tenant = tenantSeoFor(company)
  const loc = locationLabel(tenant.location)
  return buildMetadata(tenant, {
    title: `Project Map — Plots${tenant.location.area ? ` in ${tenant.location.area}` : ''}`,
    description: `Explore ${tenant.brand.legalName} plotted developments${loc ? ` around ${loc}` : ''} on an interactive map. See locations, live plot availability and starting prices, then book a free site visit.`,
    path: '/map',
    keywords: tenant.keywords,
  })
}

export default async function MapPage({ params }: { params: Promise<Params> }) {
  const { company: companySlug } = await params
  const company = await getCompanyBySlug(companySlug)
  if (!company) notFound()

  const tenant = tenantSeoFor(company)
  const logos = companyLogos(company)
  const supabase = createStaticClient()

  const [{ data: projects }, { data: landmarkRows }] = await Promise.all([
    supabase
      .from('projects')
      .select(`id, name, slug, latitude, longitude, thumbnail_url, brochure_url, map_view_enabled, plots(status, total_price)`)
      .eq('company_id', company.id)
      .eq('is_published', true),
    supabase
      .from('landmarks')
      .select('id, name, latitude, longitude, icon, image_url, custom_icon_url')
      .eq('company_id', company.id)
      .order('created_at', { ascending: true }),
  ])

  const landmarks: Landmark[] = (landmarkRows ?? []).map((l) => ({
    id: l.id,
    name: l.name,
    latitude: Number(l.latitude),
    longitude: Number(l.longitude),
    icon: l.icon,
    image_url: l.image_url,
    custom_icon_url: l.custom_icon_url,
  }))

  const mapProjects: MapProject[] = (projects ?? []).map((p) => {
    const plots = (p.plots ?? []) as Array<{ status: string; total_price: number | null }>
    let availableCount = 0
    let minPrice: number | null = null
    for (const pl of plots) {
      if (pl.status === 'available') availableCount++
      if (pl.total_price !== null && (minPrice === null || pl.total_price < minPrice)) {
        minPrice = pl.total_price
      }
    }
    return {
      id: p.id,
      name: p.name,
      slug: p.slug,
      latitude: p.latitude,
      longitude: p.longitude,
      thumbnail_url: p.thumbnail_url,
      brochure_url: p.brochure_url,
      available_count: availableCount,
      starting_price: minPrice,
      map_view_enabled: p.map_view_enabled ?? true,
    }
  })

  const totalAvailable = mapProjects.reduce((sum, p) => sum + p.available_count, 0)
  const loc = locationLabel(tenant.location)

  return (
    <>
      {/* Crawlable equivalent of the canvas map: real text + links to each
          development for search engines and screen readers. */}
      <section style={srOnly as React.CSSProperties} aria-label={`${tenant.brand.name} projects`}>
        <h1>{tenant.brand.name} Project Map — Plots{tenant.location.area ? ` in ${tenant.location.area}` : ''}</h1>
        <p>
          Explore {tenant.brand.legalName} plotted developments{loc ? ` around ${loc}` : ''}
          {' '}({tenant.location.region}). {totalAvailable > 0 ? `${totalAvailable} plots currently available.` : ''}
        </p>
        <ul>
          {mapProjects.map((p) => (
            <li key={p.id}>
              <a href={`/${p.slug}`}>{p.name}</a> — {p.available_count} plots available
              {p.starting_price ? `, from ${formatINR(p.starting_price)}` : ''}{tenant.location.area ? ` in ${tenant.location.area}` : ''}.{' '}
              <a href={`/${p.slug}/plan`}>View {p.name} site plan</a>
            </li>
          ))}
        </ul>
      </section>

      {mapProjects.length > 0 && (
        <JsonLd
          data={jsonLdGraph(
            itemListJsonLd(tenant, {
              name: `${tenant.brand.legalName} developments${tenant.location.area ? ` in ${tenant.location.area}` : ''}`,
              items: mapProjects.map((p) => ({ name: p.name, url: `/${p.slug}` })),
            }),
          )}
        />
      )}

      <div style={{ height: '100dvh', overflow: 'hidden' }}>
        {/* Warm up the tile/style connection before MapLibre's first request */}
        <link rel="preconnect" href="https://api.maptiler.com" crossOrigin="anonymous" />
        <MaplibreMapClient projects={mapProjects} landmarks={landmarks} companyName={tenant.brand.name} logoDark={logos.logoDark} logoWhite={logos.logoWhite} xsquaredLogo={logos.xsquared} />
      </div>
    </>
  )
}

'use client'

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import dynamic from 'next/dynamic'
import FileUpload from './FileUpload'
import SitePlanGeoTagger from './SitePlanGeoTagger'
import { createBrowserClient } from '@/lib/supabase/client'
import type { Tables } from '@/types/database'
import { RESERVED_PROJECT_SLUGS } from '@/lib/tenant'

const MapPinPicker = dynamic(() => import('./MapPinPicker'), { ssr: false })

type Project = Tables<'projects'>

interface ProjectFormProps {
  project?: Project
  /** Super-admin only: companies to pick the owner from. Company admins omit
      this — the DB trigger assigns their own company automatically. */
  companies?: Array<{ id: string; name: string; slug: string }>
}

function slugify(text: string) {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
}

export default function ProjectForm({ project, companies }: ProjectFormProps) {
  const isEdit = !!project
  const router = useRouter()

  const [formId] = useState(() =>
    isEdit ? project!.id : crypto.randomUUID()
  )
  const [companyId, setCompanyId] = useState(project?.company_id ?? companies?.[0]?.id ?? '')
  const [name, setName] = useState(project?.name ?? '')
  const [slug, setSlug] = useState(project?.slug ?? '')
  const [slugManuallyEdited, setSlugManuallyEdited] = useState(isEdit)
  const [latitude, setLatitude] = useState(project?.latitude?.toString() ?? '')
  const [longitude, setLongitude] = useState(project?.longitude?.toString() ?? '')
  const [description, setDescription] = useState(project?.description ?? '')
  const [isPublished, setIsPublished] = useState(project?.is_published ?? false)
  const [thumbnailUrl, setThumbnailUrl] = useState<string | null>(project?.thumbnail_url ?? null)
  const [brochureUrl, setBrochureUrl] = useState<string | null>(project?.brochure_url ?? null)
  const [sitePlanUrl, setSitePlanUrl] = useState<string | null>((project as unknown as { site_plan_image_url?: string | null })?.site_plan_image_url ?? null)
  const [sitePlanWidth, setSitePlanWidth] = useState<number | null>((project as unknown as { site_plan_width?: number | null })?.site_plan_width ?? null)
  const [sitePlanHeight, setSitePlanHeight] = useState<number | null>((project as unknown as { site_plan_height?: number | null })?.site_plan_height ?? null)
  const [mapViewEnabled, setMapViewEnabled] = useState(project?.map_view_enabled ?? true)
  const [heroImageUrl, setHeroImageUrl] = useState<string | null>(project?.hero_image_url ?? null)
  const [floatingPlaneUrl, setFloatingPlaneUrl] = useState<string | null>((project as unknown as { floating_plane_image_url?: string | null })?.floating_plane_image_url ?? null)
  const [tileImages, setTileImages] = useState<(string | null)[]>(() => {
    const stored = Array.isArray(project?.tile_images) ? project.tile_images as string[] : []
    return Array.from({ length: 6 }, (_, i) => stored[i] ?? null)
  })
  const [saving, setSaving] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [toast, setToast] = useState<string | null>(null)

  useEffect(() => {
    if (!slugManuallyEdited) {
      setSlug(slugify(name))
    }
  }, [name, slugManuallyEdited])

  // These uploads REUSE a fixed storage path (…/site-plan.jpg, …/hero.jpg, …),
  // so replacing a file keeps the same URL and every browser/CDN cache keeps
  // serving the OLD image (this caused "stretched"/mismatched site plans).
  // Cache-bust the stored URL so a replacement is picked up everywhere.
  const bust = (url: string) => `${url.split('?')[0]}?v=${Date.now()}`

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)

    // Projects are served at /{slug} on the company site — root paths like
    // /map or /book can never be project slugs.
    if ((RESERVED_PROJECT_SLUGS as readonly string[]).includes(slug.trim())) {
      setError(`"${slug.trim()}" is a reserved URL and can't be used as a project slug.`)
      return
    }

    setSaving(true)

    const supabase = createBrowserClient()
    const lat = latitude ? parseFloat(latitude) : null
    const lng = longitude ? parseFloat(longitude) : null

    const payload = {
      name: name.trim(),
      slug: slug.trim(),
      latitude: lat,
      longitude: lng,
      description: description.trim() || null,
      is_published: isPublished,
      thumbnail_url: thumbnailUrl,
      brochure_url: brochureUrl,
      site_plan_image_url: sitePlanUrl,
      site_plan_width: sitePlanWidth,
      site_plan_height: sitePlanHeight,
      map_view_enabled: mapViewEnabled,
      hero_image_url: heroImageUrl,
      floating_plane_image_url: floatingPlaneUrl,
      tile_images: tileImages.filter((u): u is string => !!u),
      // The map overlay cutout + geo pin are derived from the site-plan image;
      // with no plan they'd keep a stale artwork on the public map. Only write
      // them when clearing — while a plan exists, the Pin to Map modal is the
      // sole writer of these columns.
      ...(sitePlanUrl ? {} : { map_overlay_image_url: null, geo_bounds: null }),
    }

    try {
      if (isEdit) {
        const { error: err } = await supabase
          .from('projects')
          .update(payload)
          .eq('id', formId)
        if (err) throw err
        setSaving(false)
        setToast('Project updated successfully')
        setTimeout(() => setToast(null), 3000)
        router.refresh()
      } else {
        if (!companyId) throw new Error('Select the company this project belongs to.')
        const { error: err } = await supabase
          .from('projects')
          .insert({ id: formId, ...payload, company_id: companyId })
        if (err) throw err
        router.push(`/admin/projects/${formId}`)
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Something went wrong'
      // The publish-allowance DB trigger raises 'PUBLISH_LIMIT: <human text>'.
      setError(msg.includes('PUBLISH_LIMIT:') ? msg.split('PUBLISH_LIMIT:')[1].trim() : msg)
      setSaving(false)
    }
  }

  async function handleDelete() {
    setDeleting(true)
    const supabase = createBrowserClient()
    const { error: err } = await supabase.from('projects').delete().eq('id', formId)
    if (err) {
      setError(err.message)
      setDeleting(false)
      setConfirmDelete(false)
      return
    }
    router.push('/admin/projects')
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6 max-w-2xl">
      {!isEdit && (companies?.length ?? 0) > 1 && (
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">
            Company{' '}
            <span className="font-normal text-gray-400">(which tenant site this project belongs to)</span>
          </label>
          <select
            value={companyId}
            onChange={(e) => setCompanyId(e.target.value)}
            required
            className="w-full px-3 py-2 border border-gray-300 rounded-md text-sm bg-white focus:outline-none focus:ring-2 focus:ring-gray-900 focus:border-transparent"
          >
            {companies!.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} ({c.slug})
              </option>
            ))}
          </select>
        </div>
      )}

      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">
          Project Name
        </label>
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
          placeholder="e.g. Green Meadows Phase 1"
          className="w-full px-3 py-2 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-gray-900 focus:border-transparent"
        />
      </div>

      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">
          Slug{' '}
          <span className="font-normal text-gray-400">(used in public URL)</span>
        </label>
        <input
          type="text"
          value={slug}
          onChange={(e) => {
            setSlugManuallyEdited(true)
            setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''))
          }}
          required
          pattern="[a-z0-9][a-z0-9-]*[a-z0-9]"
          title="Lowercase letters, numbers, and hyphens only"
          className="w-full px-3 py-2 border border-gray-300 rounded-md text-sm font-mono focus:outline-none focus:ring-2 focus:ring-gray-900 focus:border-transparent"
        />
        <p className="mt-1 text-xs text-gray-400">
          Public URL on the company site: /<span className="font-medium">{slug || '…'}</span>
        </p>
      </div>

      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">
          Project Description{' '}
          <span className="font-normal text-gray-400">— shown on the company landing page</span>
        </label>
        <textarea
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          rows={3}
          placeholder="e.g. Premium plotted development nestled in the heart of Manchanbale, offering world-class amenities and serene surroundings."
          className="w-full px-3 py-2 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-gray-900 focus:border-transparent resize-none"
        />
      </div>

      <div>
        <label className="block text-sm font-medium text-gray-700 mb-2">
          Map Location{' '}
          <span className="font-normal text-gray-400">— click the map to set pin</span>
        </label>
        <MapPinPicker
          latitude={latitude ? parseFloat(latitude) : null}
          longitude={longitude ? parseFloat(longitude) : null}
          onPinChange={(lat, lng) => {
            setLatitude(lat.toFixed(6))
            setLongitude(lng.toFixed(6))
          }}
        />
        <div className="grid grid-cols-2 gap-3 mt-2">
          <div>
            <label className="block text-xs text-gray-500 mb-1">Latitude</label>
            <input
              type="text"
              value={latitude}
              onChange={(e) => setLatitude(e.target.value)}
              placeholder="12.971600"
              className="w-full px-3 py-2 border border-gray-300 rounded-md text-sm font-mono focus:outline-none focus:ring-2 focus:ring-gray-900"
            />
          </div>
          <div>
            <label className="block text-xs text-gray-500 mb-1">Longitude</label>
            <input
              type="text"
              value={longitude}
              onChange={(e) => setLongitude(e.target.value)}
              placeholder="77.594600"
              className="w-full px-3 py-2 border border-gray-300 rounded-md text-sm font-mono focus:outline-none focus:ring-2 focus:ring-gray-900"
            />
          </div>
        </div>
      </div>

      <div>
        <button
          type="button"
          role="switch"
          aria-checked={isPublished}
          onClick={() => setIsPublished((v) => !v)}
          className="flex items-center gap-3 group"
        >
          <span
            className={`relative inline-flex h-6 w-10 rounded-full transition-colors ${
              isPublished ? 'bg-gray-900' : 'bg-gray-300'
            }`}
          >
            <span
              className={`absolute top-1 left-1 h-4 w-4 rounded-full bg-white shadow transition-transform ${
                isPublished ? 'translate-x-4' : 'translate-x-0'
              }`}
            />
          </span>
          <span className="text-sm font-medium text-gray-700">
            {isPublished ? 'Published' : 'Draft'}
          </span>
        </button>
      </div>

      <div>
        <FileUpload
        companyId={companyId}
          label="Site Plan Image"
          bucket="site-plans"
          storagePath={`${formId}/site-plan.jpg`}
          accept="image/*"
          currentUrl={sitePlanUrl}
          hint="Recommended: at least 2000px on the longest side for crisp zoom. Any aspect ratio — the plan is shown in full. PNG or JPG."
          onUpload={(url) => {
            const busted = bust(url)
            setSitePlanUrl(busted)
            const img = new window.Image()
            img.onload = () => {
              setSitePlanWidth(img.naturalWidth)
              setSitePlanHeight(img.naturalHeight)
            }
            img.src = busted
          }}
          onRemove={() => {
            setSitePlanUrl(null)
            setSitePlanWidth(null)
            setSitePlanHeight(null)
          }}
        />
        {sitePlanWidth && sitePlanHeight && (
          <p className="mt-1 text-xs text-gray-400">
            Dimensions detected: {sitePlanWidth} × {sitePlanHeight}px
          </p>
        )}

        {isEdit && (
          <SitePlanGeoTagger
            projectId={formId}
            companyId={companyId}
            sitePlanImageUrl={sitePlanUrl}
            mapOverlayImageUrl={project?.map_overlay_image_url ?? null}
            projectLat={latitude ? parseFloat(latitude) : null}
            projectLng={longitude ? parseFloat(longitude) : null}
            initialGeoBounds={Array.isArray(project?.geo_bounds) ? (project.geo_bounds as number[][]) : null}
          />
        )}

      </div>

      {/* ── Map view ─────────────────────────────────────────────────────── */}
      <div className="rounded-lg border border-gray-200 p-4 space-y-4">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h3 className="text-sm font-medium text-gray-800">Map View</h3>
            <p className="text-xs text-gray-400 mt-0.5">
              Show this project&apos;s plots on the geographic map. When off, users only get the
              site-plan viewer. The site-plan viewer is always available.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={mapViewEnabled}
            onClick={() => setMapViewEnabled((v) => !v)}
            className="flex items-center gap-3 group shrink-0"
          >
            <span className={`relative inline-flex h-6 w-10 rounded-full transition-colors ${mapViewEnabled ? 'bg-gray-900' : 'bg-gray-300'}`}>
              <span className={`absolute top-1 left-1 h-4 w-4 rounded-full bg-white shadow transition-transform ${mapViewEnabled ? 'translate-x-4' : 'translate-x-0'}`} />
            </span>
            <span className="text-sm font-medium text-gray-700">{mapViewEnabled ? 'On' : 'Off'}</span>
          </button>
        </div>

        {mapViewEnabled && (
          <p className="text-xs text-gray-500">
            The map shows the site-plan image (same one, same plot mapping). To hide the
            surroundings on the map, open <span className="font-medium">Pin to Map → Edit Image</span> and
            crop / cut out the plan — that produces a transparent overlay without needing a second image.
          </p>
        )}
      </div>

      <div>
        <label className="block text-sm font-medium text-gray-700 mb-2">
          Hero Image{' '}
          <span className="font-normal text-gray-400">— center aerial photo in the scrolling plane</span>
        </label>
        {heroImageUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={heroImageUrl}
            alt="Hero preview"
            className="mb-2 w-full h-40 object-contain bg-gray-50 rounded-md border border-gray-200"
          />
        )}
        <FileUpload
        companyId={companyId}
          label=""
          bucket="project-media"
          storagePath={`${formId}/hero.jpg`}
          accept="image/*"
          currentUrl={heroImageUrl}
          hint="Recommended: 1920×1080px or larger, 16:9 landscape. This fills the screen full-bleed, so crop to a 16:9 frame before uploading."
          onUpload={(url) => setHeroImageUrl(bust(url))}
        />
      </div>

      <div>
        <label className="block text-sm font-medium text-gray-700 mb-2">
          Floating Plane Image{' '}
          <span className="font-normal text-gray-400">— image shown on the 3D plane after the landing scroll docks</span>
        </label>
        {floatingPlaneUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={floatingPlaneUrl}
            alt="Floating plane preview"
            className="mb-2 w-full h-40 object-contain bg-gray-50 rounded-md border border-gray-200"
          />
        )}
        <FileUpload
        companyId={companyId}
          label=""
          bucket="project-media"
          storagePath={`${formId}/floating-plane.jpg`}
          accept="image/*"
          currentUrl={floatingPlaneUrl}
          hint="Recommended: 1920×1080px, 16:9 landscape. Fills the 3D plane full-bleed — crop to 16:9 before uploading."
          onUpload={(url) => setFloatingPlaneUrl(bust(url))}
        />
      </div>

      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">
          Surrounding Tile Photos{' '}
          <span className="font-normal text-gray-400">— 6 parallax tiles (order matters). Recommended ≈1000×800px each, landscape.</span>
        </label>
        <div className="grid grid-cols-3 gap-3">
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i}>
              <p className="text-xs text-gray-500 mb-1">Tile {i + 1}</p>
              {tileImages[i] && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={tileImages[i]!}
                  alt={`Tile ${i + 1} preview`}
                  className="mb-1 w-full h-24 object-contain bg-gray-50 rounded border border-gray-200"
                />
              )}
              <FileUpload
        companyId={companyId}
                label=""
                bucket="project-media"
                storagePath={`${formId}/tile-${i + 1}.jpg`}
                accept="image/*"
                currentUrl={tileImages[i]}
                onUpload={(url) => {
                  setTileImages((prev) => {
                    const next = [...prev]
                    next[i] = bust(url)
                    return next
                  })
                }}
              />
            </div>
          ))}
        </div>
      </div>

      <FileUpload
        companyId={companyId}
        label="Thumbnail"
        bucket="thumbnails"
        storagePath={`${formId}/thumbnail.jpg`}
        accept="image/*"
        currentUrl={thumbnailUrl}
        hint="Recommended: 1280×800px, landscape (≈16:10). Shown on the map project card — crop to ~16:10 to avoid cropping."
        onUpload={(url) => setThumbnailUrl(bust(url))}
      />

      <FileUpload
        companyId={companyId}
        label="Brochure (PDF)"
        bucket="brochures"
        storagePath={`${formId}/${slug || 'brochure'}.pdf`}
        accept=".pdf,application/pdf"
        currentUrl={brochureUrl}
        onUpload={(url) => setBrochureUrl(bust(url))}
      />

      {error && (
        <p className="text-sm text-red-600">{error}</p>
      )}

      <div className="flex gap-3 pt-2">
        <button
          type="submit"
          disabled={saving}
          className="px-5 py-2 bg-gray-900 text-white text-sm font-medium rounded-md hover:bg-gray-800 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
        >
          {saving ? 'Saving…' : isEdit ? 'Save Changes' : 'Create Project'}
        </button>
        <button
          type="button"
          onClick={() => router.back()}
          className="px-5 py-2 border border-gray-300 text-gray-700 text-sm font-medium rounded-md hover:bg-gray-50 transition-colors"
        >
          Cancel
        </button>
      </div>

      {isEdit && (
        <div className="pt-8 mt-8 border-t border-gray-200">
          <h3 className="text-sm font-medium text-gray-700 mb-1">Danger Zone</h3>
          <p className="text-xs text-gray-400 mb-3">
            Deleting this project removes all its plots, mappings, and uploaded files permanently.
          </p>
          {!confirmDelete ? (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="px-4 py-2 border border-red-200 text-red-600 text-sm font-medium rounded-md hover:bg-red-50 transition-colors"
            >
              Delete Project
            </button>
          ) : (
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={handleDelete}
                disabled={deleting}
                className="px-4 py-2 bg-red-600 text-white text-sm font-medium rounded-md hover:bg-red-700 disabled:opacity-50 transition-colors"
              >
                {deleting ? 'Deleting…' : 'Yes, delete permanently'}
              </button>
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="px-4 py-2 border border-gray-300 text-gray-700 text-sm rounded-md hover:bg-gray-50 transition-colors"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      )}

      {toast && (
        <div className="fixed bottom-6 right-6 z-50 px-4 py-3 rounded-lg text-sm text-white bg-gray-900 shadow-lg">
          {toast}
        </div>
      )}
    </form>
  )
}

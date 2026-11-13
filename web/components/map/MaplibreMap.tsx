'use client'

import { useEffect, useRef, useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import maplibregl from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import { createBrowserClient } from '@/lib/supabase/client'
import { createLandmarkPinElement } from '@/lib/landmark-icons'
import { createProjectPinElement } from './ProjectPin'
import SidePanel from './SidePanel'
import BottomSheet from './BottomSheet'
import LandmarkRoute from './LandmarkRoute'
import type { RouteDestination, RouteResult } from './LandmarkRoute'
import SitePlanLayer from './SitePlanLayer'
import type { PlotClickPayload } from './SitePlanLayer'

export type MapProject = {
  id: string
  name: string
  slug: string
  latitude: number | null
  longitude: number | null
  thumbnail_url: string | null
  brochure_url: string | null
  available_count: number
  starting_price: number | null
  /** When false, the on-map plot overlay ("map view") is not shown for this project. */
  map_view_enabled: boolean
}

export type Landmark = {
  id: string
  name: string
  latitude: number
  longitude: number
  icon: string
  /** Photo shown in the pin's hover preview card. */
  image_url: string | null
  /** Favicon-style uploaded icon replacing the built-in SVG in the pin. */
  custom_icon_url: string | null
}

export type PanelData = {
  availableCount: number
  startingPrice: number | null
}

/** Driving distance of the active landmark route (approx = straight-line fallback). */
export type ActiveRouteInfo = { km: number; approx: boolean }

export type SelectedPlot = PlotClickPayload

interface Props {
  projects: MapProject[]
  /** Company-wide landmarks — shown for every project. */
  landmarks: Landmark[]
  /** Tenant display name for the "By …" eyebrow in the project panel. */
  companyName: string
  initialSlug?: string
  logoDark?: string | null
  logoWhite?: string | null
  xsquaredLogo?: string | null
}

// Strip BOM character if accidentally included in env var
const MAPTILER_KEY = (process.env.NEXT_PUBLIC_MAPTILER_KEY ?? '').replace(/^﻿/, '')

const DEFAULT_CENTER: [number, number] = [77.5946, 12.9716]
const DEFAULT_ZOOM = 10

const PANEL_W = 312
// Keep in sync with BottomSheet MINI_DVH / PEEK_DVH — the base-view toggle sits
// just above the sheet at whichever snap it's resting on (full reuses peek since
// the toggle is hidden behind the expanded sheet anyway).
const MINI_SHEET_DVH = 9
const PEEK_SHEET_DVH = 38

export default function MaplibreMap({ projects, landmarks, companyName, initialSlug, logoDark = null, logoWhite = null, xsquaredLogo = null }: Props) {
  const containerRef = useRef<HTMLDivElement>(null)
  const markersRef = useRef<Array<{ marker: maplibregl.Marker; el: HTMLElement }>>([])
  const landmarkMarkersRef = useRef<maplibregl.Marker[]>([])
  const mapRef = useRef<maplibregl.Map | null>(null)
  // Sequence number for pin-click panel fetches (see handlePinClick).
  const panelReqRef = useRef(0)
  const router = useRouter()
  const [mapInstance, setMapInstance] = useState<maplibregl.Map | null>(null)

  const [selectedProject, setSelectedProject] = useState<MapProject | null>(null)
  const [panelData, setPanelData] = useState<PanelData | null>(null)
  const [isPanelLoading, setIsPanelLoading] = useState(false)
  const [activeLandmark, setActiveLandmark] = useState<Landmark | null>(null)
  const [activeRouteInfo, setActiveRouteInfo] = useState<ActiveRouteInfo | null>(null)
  const [selectedPlot, setSelectedPlot] = useState<SelectedPlot | null>(null)
  const [highZoom, setHighZoom] = useState(false)
  const [baseView, setBaseView] = useState<'satellite' | 'normal'>('satellite')
  const [isMobile, setIsMobile] = useState(false)
  const [sheetSnap, setSheetSnap] = useState<'mini' | 'peek' | 'full'>('peek')

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 767px)')
    const update = () => setIsMobile(mq.matches)
    update()
    mq.addEventListener('change', update)
    return () => mq.removeEventListener('change', update)
  }, [])

  const totalProjects = projects.filter((p) => p.available_count > 0).length
  const totalAvailable = projects.reduce((s, p) => s + p.available_count, 0)

  const validProjects = projects.filter(
    (p): p is MapProject & { latitude: number; longitude: number } =>
      p.latitude !== null && p.longitude !== null
  )

  useEffect(() => {
    if (!containerRef.current) return

    const container = containerRef.current

    // Lenis listens at document level in bubble phase. stopPropagation on the
    // container prevents Lenis from ever seeing wheel events from inside the map,
    // which is the only reliable way to keep MapLibre scroll-zoom working.
    const stopWheel = (e: WheelEvent) => { e.stopPropagation(); e.preventDefault() }
    container.addEventListener('wheel', stopWheel, { passive: false })

    const map = new maplibregl.Map({
      container,
      style: '/api/map/esri-style',
      center: DEFAULT_CENTER,
      zoom: DEFAULT_ZOOM,
      scrollZoom: true,
      dragPan: true,
      dragRotate: true,
      pitchWithRotate: true,
    })

    mapRef.current = map
    map.addControl(new maplibregl.NavigationControl({ showCompass: true, visualizePitch: true }), 'bottom-right')
    map.on('load', () => {
      // Add the MapTiler streets source/layer client-side so NEXT_PUBLIC_MAPTILER_KEY
      // is guaranteed to be available (NEXT_PUBLIC_ vars can be unreliable in API routes).
      if (MAPTILER_KEY) {
        map.addSource('streets', {
          type: 'raster',
          tiles: [`https://api.maptiler.com/maps/streets-v2/{z}/{x}/{y}.png?key=${MAPTILER_KEY}`],
          tileSize: 256,
          maxzoom: 22,
          attribution: '© MapTiler © OpenStreetMap contributors',
        })
        // Insert below imagery so layer order is: background → streets → imagery → reference
        map.addLayer(
          { id: 'streets', type: 'raster', source: 'streets', layout: { visibility: 'none' } },
          'imagery'
        )
      }
      setMapInstance(map)
    })
    // Reveal the site plan + decorators earlier so they appear at a lower zoom.
    map.on('zoom', () => setHighZoom(map.getZoom() >= 14))

    return () => {
      container.removeEventListener('wheel', stopWheel)
      map.remove()
      mapRef.current = null
      setMapInstance(null)
      setHighZoom(false)
    }
  }, [])

  useEffect(() => {
    if (!mapInstance) return

    markersRef.current.forEach(({ marker }) => marker.remove())
    markersRef.current = []

    // Auto-select: prefer ?project=slug, fall back to solo project
    const preselect = initialSlug
      ? validProjects.findIndex((p) => p.slug === initialSlug)
      : validProjects.length === 1 ? 0 : -1

    // No preselect → frame all projects. With a preselect, the cinematic
    // fly-in below owns the camera from the wide default view.
    if (validProjects.length > 0 && preselect === -1) {
      if (validProjects.length === 1) {
        mapInstance.flyTo({ center: [validProjects[0].longitude, validProjects[0].latitude], zoom: 12 })
      } else {
        const bounds = new maplibregl.LngLatBounds()
        validProjects.forEach((p) => bounds.extend([p.longitude, p.latitude]))
        mapInstance.fitBounds(bounds, { padding: 80 })
      }
    }

    validProjects.forEach((project) => {
      const el = createProjectPinElement(project, logoWhite)
      el.addEventListener('click', () => handlePinClick(project, el))

      const marker = new maplibregl.Marker({ element: el, anchor: 'bottom' })
        .setLngLat([project.longitude, project.latitude])
        .addTo(mapInstance)

      markersRef.current.push({ marker, el })
    })

    if (preselect !== -1) {
      // Landing on the map with a project: slow, cinematic glide from the wide
      // view down into the site plan (the overlay dissolves in with the zoom).
      handlePinClick(validProjects[preselect], markersRef.current[preselect].el, true)
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapInstance, projects])

  // Toggle the base layers between Esri satellite imagery and the MapTiler
  // streets ("normal") raster. Overlay layers (site plan, decorators, polygons)
  // are added on top by SitePlanLayer, so they are unaffected by this switch.
  useEffect(() => {
    if (!mapInstance) return
    const sat = baseView === 'satellite'
    const apply = () => {
      if (mapInstance.getLayer('imagery'))   mapInstance.setLayoutProperty('imagery',   'visibility', sat ? 'visible' : 'none')
      if (mapInstance.getLayer('reference')) mapInstance.setLayoutProperty('reference', 'visibility', sat ? 'visible' : 'none')
      if (mapInstance.getLayer('streets'))   mapInstance.setLayoutProperty('streets',   'visibility', sat ? 'none' : 'visible')
    }
    if (mapInstance.isStyleLoaded()) apply()
    else mapInstance.once('styledata', apply)
  }, [mapInstance, baseView])

  // Keep latest activeLandmark accessible inside marker click handlers
  const activeLandmarkRef = useRef<Landmark | null>(null)
  activeLandmarkRef.current = activeLandmark

  // Render aesthetic landmark pins (with admin-chosen icons). Landmarks are
  // company-wide, so they are always on the map regardless of selection.
  useEffect(() => {
    if (!mapInstance) return
    landmarkMarkersRef.current.forEach((m) => m.remove())
    landmarkMarkersRef.current = []
    for (const lm of landmarks) {
      const el = createLandmarkPinElement(lm.icon, lm.name, {
        customIconUrl: lm.custom_icon_url,
        imageUrl: lm.image_url,
      })
      el.addEventListener('click', (e) => {
        e.stopPropagation()
        handleLandmarkSelect(activeLandmarkRef.current?.id === lm.id ? null : lm)
      })
      const marker = new maplibregl.Marker({ element: el, anchor: 'bottom' })
        .setLngLat([lm.longitude, lm.latitude])
        .addTo(mapInstance)
      landmarkMarkersRef.current.push(marker)
    }
    return () => {
      landmarkMarkersRef.current.forEach((m) => m.remove())
      landmarkMarkersRef.current = []
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapInstance, landmarks])

  async function handlePinClick(project: MapProject, clickedEl: HTMLElement, cinematic = false) {
    markersRef.current.forEach(({ el }) => el.classList.remove('active'))
    clickedEl.classList.add('active')

    setSelectedProject(project)
    setIsPanelLoading(true)
    setPanelData(null)
    setActiveLandmark(null)
    setActiveRouteInfo(null)
    setSelectedPlot(null)

    // Glide in past the overlay's zoom-fade band (14.4 → 16.4, see
    // SitePlanLayer) so the site render dissolves IN as the camera arrives and
    // lands fully opaque over the plots. Page-entry (?project=) gets the
    // slowest cinematic fly-in from the wide view; a pin click is a touch
    // quicker but still unhurried — the overlay layers also fade in on mount
    // (SitePlanLayer FADE_IN_MS), so plan + plots materialise with the camera
    // instead of flashing open.
    if (mapRef.current && project.latitude != null && project.longitude != null) {
      mapRef.current.flyTo({
        center: [project.longitude, project.latitude],
        zoom: 16.6,
        padding: { right: PANEL_W, top: 0, bottom: 0, left: 0 },
        duration: cinematic ? 3600 : 2800,
        essential: true,
      })
    }

    const supabase = createBrowserClient()

    // Fast pin A → pin B clicks: drop A's response if it resolves after B's,
    // or B's panel would show A's availability and starting price.
    const reqId = ++panelReqRef.current
    const plotsRes = await supabase
      .from('plots')
      .select('status, total_price')
      .eq('project_id', project.id)
    if (reqId !== panelReqRef.current) return

    const plots = (plotsRes.data ?? []) as { status: string; total_price: number | null }[]
    let availableCount = 0
    let minPrice: number | null = null
    for (const pl of plots) {
      if (pl.status === 'available') availableCount++
      if (pl.total_price !== null && (minPrice === null || pl.total_price < minPrice)) {
        minPrice = pl.total_price
      }
    }

    setPanelData({
      availableCount,
      startingPrice: minPrice,
    })
    setIsPanelLoading(false)
  }

  function handlePlotClick(plot: SelectedPlot) {
    setSelectedPlot(plot)
  }

  function handleViewSitePlan() {
    if (selectedProject) router.push(`/${selectedProject.slug}/plan`)
  }

  function handleClose() {
    markersRef.current.forEach(({ el }) => el.classList.remove('active'))
    setSelectedProject(null)
    setPanelData(null)
    setActiveLandmark(null)
    setActiveRouteInfo(null)
    setSelectedPlot(null)
    mapRef.current?.easeTo({ padding: { right: 0, top: 0, bottom: 0, left: 0 }, duration: 350 })
  }

  // Camera padding while routes are on screen: desktop reserves room for the
  // side panel only when a project is selected (all-projects mode has no panel).
  function routePadding(panelOpen: boolean) {
    return isMobile
      ? { top: 80, bottom: 120, left: 36, right: 36 }
      : { top: 90, bottom: 90, left: 90, right: panelOpen ? PANEL_W + 50 : 90 }
  }

  function handleLandmarkSelect(landmark: Landmark | null) {
    setActiveLandmark(landmark)
    setActiveRouteInfo(null)
    const map = mapRef.current
    if (!map) return

    const projectSelected = !!(selectedProject?.latitude && selectedProject?.longitude)

    if (landmark) {
      // Zoom out just enough to frame the landmark plus its route target(s):
      // the selected project, or EVERY project when none is selected.
      const bounds = new maplibregl.LngLatBounds()
      bounds.extend([landmark.longitude, landmark.latitude])
      if (projectSelected) {
        bounds.extend([selectedProject!.longitude!, selectedProject!.latitude!])
      } else {
        validProjects.forEach((p) => bounds.extend([p.longitude, p.latitude]))
      }
      map.fitBounds(bounds, {
        // Mobile: the sheet minimizes, so reserve a little room at the bottom for
        // its title bar; desktop: reserve room on the right for the side panel.
        padding: routePadding(projectSelected),
        maxZoom: 15,
        duration: 800,
      })
    } else if (projectSelected) {
      // Cleared — return to the focused project view (same zoom as pin entry,
      // past the overlay fade band so the render is fully visible again).
      map.easeTo({
        center: [selectedProject!.longitude!, selectedProject!.latitude!],
        zoom: 16.6,
        padding: isMobile ? { top: 0, bottom: 0, left: 0, right: 0 } : { right: PANEL_W, top: 0, bottom: 0, left: 0 },
        duration: 800,
      })
    } else if (validProjects.length > 0) {
      // Cleared with no project selected — back to the all-projects framing.
      const bounds = new maplibregl.LngLatBounds()
      validProjects.forEach((p) => bounds.extend([p.longitude, p.latitude]))
      map.fitBounds(bounds, { padding: 80, duration: 800 })
    }
  }

  // Once the driving routes arrive, pull the camera back to frame EVERY route
  // in full (not just the straight lines between the endpoints), and surface
  // the driving distance for the panel chip in single-project mode.
  function handleRoutes(routes: RouteResult[]) {
    const map = mapRef.current
    if (!map || routes.length === 0) return
    const all = routes.flatMap((r) => r.coords)
    if (all.length < 2) return
    const bounds = all.reduce(
      (b, c) => b.extend(c),
      new maplibregl.LngLatBounds(all[0], all[0]),
    )
    map.fitBounds(bounds, {
      padding: routePadding(!!selectedProject),
      maxZoom: 15,
      duration: 900,
    })
    if (selectedProject && routes.length === 1) {
      setActiveRouteInfo({ km: routes[0].distanceKm, approx: routes[0].approx })
    }
  }

  // Route endpoints. Project selected: project → landmark (one route). No
  // project: landmark → every project, each badge labeled with the project name.
  const routeOrigin = activeLandmark
    ? selectedProject?.latitude && selectedProject?.longitude
      ? { lat: selectedProject.latitude, lng: selectedProject.longitude }
      : { lat: activeLandmark.latitude, lng: activeLandmark.longitude }
    : null

  const routeDestinations: RouteDestination[] = activeLandmark
    ? selectedProject?.latitude && selectedProject?.longitude
      ? [{ id: activeLandmark.id, lat: activeLandmark.latitude, lng: activeLandmark.longitude }]
      : validProjects.map((p) => ({ id: p.id, lat: p.latitude, lng: p.longitude, label: p.name }))
    : []

  return (
    <div className="flex flex-col h-full">
      {/* Topbar */}
      <div
        style={{
          height: isMobile ? 56 : 68,
          flexShrink: 0,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          padding: isMobile ? '0 16px' : '0 34px',
          background: 'var(--paper)',
          borderBottom: '1px solid var(--n-100)',
          zIndex: 40,
        }}
      >
        {/* Left: logo (links back to brochure) */}
        <Link href="/" style={{ display: 'flex', alignItems: 'center', gap: 10, textDecoration: 'none', flexShrink: 0, minWidth: 0 }}>
          {logoDark && (
            <Image src={logoDark} alt="Company logo" height={30} width={75} style={{ height: isMobile ? 24 : 30, width: 'auto' }} unoptimized />
          )}
          {xsquaredLogo && !isMobile && (
            <Image src={xsquaredLogo} alt="" height={22} width={75} style={{ height: 22, width: 'auto', borderLeft: '1px solid var(--n-300)', paddingLeft: 10 }} unoptimized />
          )}
        </Link>

        {/* Right: counts + callback button */}
        <div style={{ display: 'flex', alignItems: 'center', gap: isMobile ? 10 : 21, minWidth: 0 }}>
          {isMobile ? (
            <span style={{ fontFamily: 'var(--font-body)', fontSize: 12, color: 'var(--n-500)', whiteSpace: 'nowrap' }}>
              <strong style={{ fontFamily: 'var(--font-display)', color: 'var(--ink)', fontSize: 16, fontWeight: 700 }}>
                {totalAvailable}
              </strong>
              {' '}plots
            </span>
          ) : (
            <span style={{ fontFamily: 'var(--font-body)', fontSize: 14, color: 'var(--n-500)' }}>
              <strong style={{ fontFamily: 'var(--font-display)', color: 'var(--ink)', fontSize: 23, fontWeight: 700 }}>
                {totalProjects}
              </strong>
              {' '}projects ·{' '}
              <strong style={{ fontFamily: 'var(--font-display)', color: 'var(--ink)', fontSize: 23, fontWeight: 700 }}>
                {totalAvailable}
              </strong>
              {' '}plots available
            </span>
          )}
          <button
            onClick={() => window.dispatchEvent(new CustomEvent('open-entry-popup'))}
            style={{
              background: 'var(--indian-red)',
              color: '#fff',
              fontFamily: 'var(--font-body)',
              fontWeight: 500,
              fontSize: isMobile ? 13 : 14,
              padding: isMobile ? '8px 14px' : '11px 24px',
              border: 'none',
              borderRadius: 4,
              cursor: 'pointer',
              transition: 'background .18s',
              whiteSpace: 'nowrap',
              flexShrink: 0,
            }}
            onMouseEnter={(e) => { (e.currentTarget as HTMLElement).style.background = 'var(--indian-700)' }}
            onMouseLeave={(e) => { (e.currentTarget as HTMLElement).style.background = 'var(--indian-red)' }}
          >
            {isMobile ? 'Callback' : 'Request callback'}
          </button>
        </div>
      </div>

      {/* Map area — data-lenis-prevent stops Lenis from eating MapLibre wheel events */}
      <div className="flex-1 relative overflow-hidden" data-lenis-prevent>
        <div ref={containerRef} className="w-full h-full" style={{ touchAction: 'none' }} />

        <LandmarkRoute map={mapInstance} origin={routeOrigin} destinations={routeDestinations} onRoutes={handleRoutes} />

        {/* Base-view toggle — satellite vs normal street map.
            On mobile it lifts above the peeking bottom sheet (~38dvh, see BottomSheet
            PEEK_DVH) when a project is selected — bottom-left avoids the top FilterBar
            (SitePlanLayer) and bottom-right NavigationControl. */}
        <div
          style={{
            position: 'absolute', left: 12, zIndex: 30,
            top: 'auto',
            bottom: isMobile && selectedProject ? `calc(${sheetSnap === 'mini' ? MINI_SHEET_DVH : PEEK_SHEET_DVH}dvh + 12px)` : 12,
            transition: 'bottom 0.34s cubic-bezier(0.32,0.72,0,1)',
            display: 'flex', gap: 2, padding: 3,
            background: 'var(--surface)', borderRadius: 8,
            border: '1px solid var(--n-100)', boxShadow: 'var(--shadow-md)',
          }}
        >
          {([['satellite', 'Satellite'], ['normal', 'Map']] as const).map(([v, label]) => {
            const active = baseView === v
            return (
              <button
                key={v}
                onClick={() => setBaseView(v)}
                style={{
                  fontFamily: 'var(--font-body)', fontSize: 12, fontWeight: 500,
                  padding: '6px 14px', border: 'none', borderRadius: 6, cursor: 'pointer',
                  background: active ? 'var(--ink)' : 'transparent',
                  color: active ? 'var(--paper)' : 'var(--n-500)',
                  transition: 'background .15s, color .15s',
                }}
              >
                {label}
              </button>
            )
          })}
        </div>

        {/* Site plan layer ("map view") — mounts when zoom ≥ 16 and a project is
            selected, and only when the project has map view enabled. */}
        {highZoom && selectedProject && selectedProject.map_view_enabled && mapInstance && (
          <SitePlanLayer
            key={selectedProject.id}
            map={mapInstance}
            projectId={selectedProject.id}
            onPlotClick={handlePlotClick}
          />
        )}

        {/* Desktop side panel — outer wrapper is pointer-events-none so it never
            blocks the map; SidePanel returns null when closed and has
            pointer-events:auto on its own root element */}
        <div className="hidden md:block absolute inset-0 pointer-events-none">
          <SidePanel
            project={selectedProject}
            companyName={companyName}
            data={panelData}
            landmarks={landmarks}
            loading={isPanelLoading}
            activeLandmark={activeLandmark}
            activeRouteInfo={activeRouteInfo}
            selectedPlot={selectedPlot}
            onClose={handleClose}
            onLandmarkSelect={handleLandmarkSelect}
            onPlotBack={() => setSelectedPlot(null)}
            onViewSitePlan={handleViewSitePlan}
          />
        </div>

        {/* Mobile bottom sheet — same pattern */}
        <div className="md:hidden absolute inset-0 pointer-events-none">
          <BottomSheet
            project={selectedProject}
            companyName={companyName}
            data={panelData}
            landmarks={landmarks}
            loading={isPanelLoading}
            activeLandmark={activeLandmark}
            activeRouteInfo={activeRouteInfo}
            selectedPlot={selectedPlot}
            onClose={handleClose}
            onLandmarkSelect={handleLandmarkSelect}
            onPlotBack={() => setSelectedPlot(null)}
            onViewSitePlan={handleViewSitePlan}
            onSnapChange={setSheetSnap}
          />
        </div>
      </div>
    </div>
  )
}

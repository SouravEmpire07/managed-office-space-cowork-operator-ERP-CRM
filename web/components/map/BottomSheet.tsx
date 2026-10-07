'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { gsap } from 'gsap'
import { PlotSpecGrid, formatPrice, type Spec } from '@/components/plot/PlotSpecGrid'
import PlotPricingLive from '@/components/plot/PlotPricingLive'
import type { MapProject, PanelData, Landmark, SelectedPlot, ActiveRouteInfo } from './MaplibreMap'
import { haversineKm, formatDistKm } from '@/lib/geo'

// Snap heights as a share of the dynamic viewport (dvh = mobile nav-bar safe).
// mini = a slim bar that keeps the map/site plan in view; peek = essentials;
// full = everything. Dragging snaps to the nearest of these and NEVER closes —
// only the ✕ deselects the project. Keep PEEK in sync with the base-view toggle
// lift in MaplibreMap.tsx.
const MINI_DVH = 9
const PEEK_DVH = 38
const FULL_DVH = 88
const SNAP_TRANSITION = 'height 0.34s cubic-bezier(0.32,0.72,0,1), transform 0.34s cubic-bezier(0.32,0.72,0,1)'

interface Props {
  project: MapProject | null
  companyName: string
  data: PanelData | null
  landmarks: Landmark[]
  loading: boolean
  activeLandmark: Landmark | null
  /** Driving distance of the active route (null until the route resolves). */
  activeRouteInfo: ActiveRouteInfo | null
  selectedPlot: SelectedPlot | null
  onClose: () => void
  onLandmarkSelect: (landmark: Landmark | null) => void
  onPlotBack: () => void
  onViewSitePlan: () => void
  onSnapChange?: (snap: Snap) => void
}

const STATUS_COLOR: Record<string, string> = {
  available: '#22c55e',
  booked: '#ef4444',
  sold: '#7f1d1d',
  blocked: '#9ca3af',
  negotiation: '#f59e0b',
}
const STATUS_LABEL: Record<string, string> = {
  available: 'Available',
  booked: 'Booked',
  sold: 'Sold',
  blocked: 'Blocked',
  negotiation: 'Negotiation',
}

export type Snap = 'mini' | 'peek' | 'full'
const SNAP_DVH: Record<Snap, number> = { mini: MINI_DVH, peek: PEEK_DVH, full: FULL_DVH }

export default function BottomSheet({
  project,
  companyName,
  data,
  landmarks,
  loading,
  activeLandmark,
  activeRouteInfo,
  selectedPlot,
  onClose,
  onLandmarkSelect,
  onPlotBack,
  onViewSitePlan,
  onSnapChange,
}: Props) {
  const sheetRef = useRef<HTMLDivElement>(null)
  const router = useRouter()
  const [snap, setSnap] = useState<Snap>('peek')

  // Report snap so the map can keep the base-view toggle just above the sheet.
  useEffect(() => { onSnapChange?.(snap) }, [snap, onSnapChange])

  const drag = useRef({ active: false, startY: 0, startH: 0, moved: false })

  const snapPx = () => {
    const vh = window.innerHeight
    return { mini: (vh * MINI_DVH) / 100, peek: (vh * PEEK_DVH) / 100, full: (vh * FULL_DVH) / 100 }
  }

  const settle = (target: Snap) => {
    const el = sheetRef.current
    if (!el) return
    el.style.transition = SNAP_TRANSITION
    el.style.transform = 'translateY(0px)'
    el.style.height = `${SNAP_DVH[target]}dvh`
    setSnap(target)
  }

  // Entrance: reset to peek and slide up whenever a project opens.
  useEffect(() => {
    const el = sheetRef.current
    if (!el || !project) return
    setSnap('peek')
    el.style.transition = 'none'
    el.style.height = `${PEEK_DVH}dvh`
    gsap.fromTo(el, { y: '100%', opacity: 0 }, { y: 0, opacity: 1, duration: 0.34, ease: 'power2.out' })
  }, [project])

  // Selecting a landmark minimizes the sheet so the zoomed-out route is fully
  // visible (the map fits project+landmark bounds in MaplibreMap).
  useEffect(() => {
    if (!activeLandmark) return
    const el = sheetRef.current
    if (!el) return
    el.style.transition = SNAP_TRANSITION
    el.style.transform = 'translateY(0px)'
    el.style.height = `${MINI_DVH}dvh`
    setSnap('mini')
  }, [activeLandmark])

  function onPointerDown(e: React.PointerEvent) {
    const el = sheetRef.current
    if (!el) return
    drag.current = { active: true, startY: e.clientY, startH: el.getBoundingClientRect().height, moved: false }
    el.style.transition = 'none'
    e.currentTarget.setPointerCapture(e.pointerId)
  }

  function onPointerMove(e: React.PointerEvent) {
    const d = drag.current
    const el = sheetRef.current
    if (!d.active || !el) return
    const dy = e.clientY - d.startY
    if (Math.abs(dy) > 6) d.moved = true
    const { mini, full } = snapPx()
    const h = Math.max(mini, Math.min(d.startH - dy, full)) // drag up → taller, clamped
    el.style.height = `${h}px`
  }

  function onPointerUp(e: React.PointerEvent) {
    const d = drag.current
    const el = sheetRef.current
    if (!d.active || !el) return
    d.active = false
    try { e.currentTarget.releasePointerCapture(e.pointerId) } catch {}

    // Tap (no real movement) toggles peek ⇄ mini (full collapses to peek).
    if (!d.moved) {
      settle(snap === 'peek' ? 'mini' : 'peek')
      return
    }

    // Dragged → snap to the nearest of mini / peek / full. Never closes.
    const px = snapPx()
    const h = el.getBoundingClientRect().height
    let best: Snap = 'peek'
    for (const s of ['mini', 'peek', 'full'] as Snap[]) {
      if (Math.abs(px[s] - h) < Math.abs(px[best] - h)) best = s
    }
    settle(best)
  }

  if (!project) return null

  const sheetBase: React.CSSProperties = {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    background: 'var(--surface)',
    borderRadius: '16px 16px 0 0',
    boxShadow: 'var(--shadow-lg)',
    zIndex: 30,
    height: `${PEEK_DVH}dvh`,
    maxHeight: `${FULL_DVH}dvh`,
    display: 'flex',
    flexDirection: 'column',
    transform: 'translateY(100%)',
    pointerEvents: 'auto',
    overflow: 'hidden',
    overscrollBehavior: 'contain',
    willChange: 'height, transform',
  }

  const ctaWrap: React.CSSProperties = {
    padding: '12px 20px calc(16px + env(safe-area-inset-bottom))',
    flexShrink: 0,
    borderTop: '1px solid var(--n-100)',
  }

  return (
    <div ref={sheetRef} style={sheetBase}>
      {snap === 'mini' ? (
        /* ── Minimized: just the title; tap anywhere (or drag up) to expand ── */
        <div
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          style={{ flex: 1, display: 'flex', alignItems: 'center', gap: 12, padding: '4px 14px 0 20px', cursor: 'pointer', touchAction: 'none', position: 'relative' }}
        >
          <div style={{ position: 'absolute', top: 8, left: '50%', transform: 'translateX(-50%)', width: 40, height: 4, background: 'var(--n-200)', borderRadius: 999 }} />
          <div style={{ flex: 1, minWidth: 0, fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: 'clamp(16px, 4.6vw, 20px)', textTransform: 'uppercase', color: 'var(--ink)', lineHeight: 1, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {selectedPlot ? `Plot ${selectedPlot.identifier}` : project.name}
          </div>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="var(--n-400)" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}>
            <path d="M18 15l-6-6-6 6" />
          </svg>
          <button
            onPointerDown={(e) => e.stopPropagation()}
            onClick={onClose}
            aria-label="Close"
            style={{ flexShrink: 0, padding: 6, borderRadius: '50%', border: 'none', background: 'none', color: 'var(--n-400)', cursor: 'pointer', display: 'flex' }}
          >
            <svg width="16" height="16" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
      ) : (
        <>
      {/* Drag handle — gesture target (resize / expand / minimize / tap-to-toggle) */}
      <div
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        style={{ flexShrink: 0, display: 'flex', justifyContent: 'center', padding: '12px 0 8px', cursor: 'grab', touchAction: 'none' }}
      >
        <div style={{ width: 40, height: 4, background: 'var(--n-200)', borderRadius: 999 }} />
      </div>

      {selectedPlot ? (
        /* ── Plot detail view ──────────────────────────────── */
        <PlotView
          project={project}
          plot={selectedPlot}
          ctaWrap={ctaWrap}
          onPlotBack={onPlotBack}
          onClose={onClose}
          onBookVisit={() => router.push(`/book?project=${encodeURIComponent(project.slug)}`)}
        />
      ) : (
        /* ── Project view ──────────────────────────────────── */
        <>
          <div style={{ flexShrink: 0, display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', padding: '0 20px 12px', borderBottom: '1px solid var(--n-100)' }}>
            <div>
              <div style={{ fontSize: 11, letterSpacing: '0.22em', textTransform: 'uppercase', color: 'var(--indian-red)', fontWeight: 700, fontFamily: 'var(--font-body)' }}>
                By {companyName}
              </div>
              <h2 style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: 'var(--t-h3)', lineHeight: 1, textTransform: 'uppercase', margin: '2px 0 0', color: 'var(--ink)' }}>
                {project.name}
              </h2>
            </div>
            <CloseButton onClose={onClose} />
          </div>

          <div style={{ flex: 1, overflowY: 'auto', WebkitOverflowScrolling: 'touch', padding: '16px 20px' }}>
            {loading ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {[1, 2].map((i) => (
                  <div key={i} style={{ height: 16, borderRadius: 4, background: 'var(--n-100)', animation: 'pulse 1.5s infinite' }} />
                ))}
              </div>
            ) : (
              <>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 16 }}>
                  <div style={{ background: 'var(--n-50)', borderRadius: 10, padding: 13 }}>
                    <div style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.1em', color: 'var(--n-500)', fontFamily: 'var(--font-body)' }}>Available</div>
                    <div style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: 'var(--t-h3)', lineHeight: 1, marginTop: 4, color: 'var(--ink)' }}>
                      {data?.availableCount ?? 0} <small style={{ fontSize: 12, color: 'var(--n-500)' }}>plots</small>
                    </div>
                  </div>
                  <div style={{ background: 'var(--n-50)', borderRadius: 10, padding: 13 }}>
                    <div style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.1em', color: 'var(--n-500)', fontFamily: 'var(--font-body)' }}>Starting price</div>
                    <div style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: 'var(--t-h3)', lineHeight: 1, marginTop: 4, color: 'var(--ink)' }}>
                      {data?.startingPrice ? formatPrice(data.startingPrice) : '—'}
                    </div>
                  </div>
                </div>

                {project.brochure_url && (
                  <a
                    href={project.brochure_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{
                      display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
                      padding: '12px', marginBottom: 16,
                      background: 'var(--n-50)', color: 'var(--ink)',
                      border: '1px solid var(--n-200)', borderRadius: 8,
                      fontFamily: 'var(--font-body)', fontWeight: 500, fontSize: 14,
                      textDecoration: 'none',
                    }}
                  >
                    <svg width="16" height="16" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 14.25v-2.625a3.375 3.375 0 00-3.375-3.375h-1.5A1.125 1.125 0 0113.5 7.125v-1.5a3.375 3.375 0 00-3.375-3.375H8.25m2.25 0H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 00-9-9z" />
                    </svg>
                    View brochure
                  </a>
                )}

                {landmarks.length > 0 && (
                  <div>
                    <div style={{ fontSize: 11, letterSpacing: '0.12em', textTransform: 'uppercase', color: 'var(--n-500)', fontFamily: 'var(--font-body)', marginBottom: 8 }}>
                      Nearby landmarks · tap for route
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                      {landmarks.map((lm) => {
                        const isActive = activeLandmark?.id === lm.id
                        // Active chip upgrades to the actual driving distance once
                        // the route resolves; otherwise straight-line estimate.
                        const dist = isActive && activeRouteInfo
                          ? `${activeRouteInfo.approx ? '~' : ''}${formatDistKm(activeRouteInfo.km)}`
                          : project?.latitude && project?.longitude
                            ? formatDistKm(haversineKm(project.latitude, project.longitude, lm.latitude, lm.longitude))
                            : null
                        return (
                          <button
                            key={lm.id}
                            onClick={() => onLandmarkSelect(isActive ? null : lm)}
                            style={{
                              fontFamily: 'var(--font-body)',
                              fontSize: 12,
                              fontWeight: 500,
                              padding: '6px 12px',
                              borderRadius: 999,
                              border: `1px solid ${isActive ? 'var(--forest-green)' : 'var(--n-300)'}`,
                              background: isActive ? 'var(--forest-green)' : 'var(--surface)',
                              color: isActive ? '#fff' : 'var(--n-600)',
                              cursor: 'pointer',
                            }}
                          >
                            {lm.name}{dist ? <span style={{ opacity: 0.7, marginLeft: 5 }}>— {dist}</span> : null}
                          </button>
                        )
                      })}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>

          {!loading && (
            <div style={ctaWrap}>
              <button
                onClick={onViewSitePlan}
                style={{
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  width: '100%', padding: '13px 24px',
                  background: 'var(--forest-deep)', color: '#fff',
                  border: 'none', borderRadius: 8,
                  fontFamily: 'var(--font-body)', fontWeight: 500, fontSize: 14, cursor: 'pointer',
                }}
              >
                View site plan ›
              </button>
            </div>
          )}
        </>
      )}
        </>
      )}
    </div>
  )
}

function CloseButton({ onClose }: { onClose: () => void }) {
  return (
    <button
      onClick={onClose}
      aria-label="Close"
      style={{ padding: '6px', borderRadius: '50%', border: 'none', background: 'none', color: 'var(--n-400)', cursor: 'pointer', flexShrink: 0 }}
    >
      <svg width="16" height="16" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
      </svg>
    </button>
  )
}

function PlotView({
  project,
  plot,
  ctaWrap,
  onPlotBack,
  onClose,
  onBookVisit,
}: {
  project: MapProject
  plot: SelectedPlot
  ctaWrap: React.CSSProperties
  onPlotBack: () => void
  onClose: () => void
  onBookVisit: () => void
}) {
  const statusColor = STATUS_COLOR[plot.status] ?? '#9ca3af'

  const specs: Spec[] = []
  if (plot.widthFt && plot.depthFt) specs.push({ label: 'Dimensions', value: `${plot.widthFt}×${plot.depthFt} ft` })
  if (plot.areaSqft != null) specs.push({ label: 'Area', value: `${plot.areaSqft.toLocaleString('en-IN')} sqft` })
  if (plot.facing) specs.push({ label: 'Facing', value: plot.facing })

  return (
    <>
      {/* Header */}
      <div style={{ flexShrink: 0, display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', padding: '0 20px 12px', borderBottom: '1px solid var(--n-100)' }}>
        <div style={{ minWidth: 0 }}>
          <button
            onClick={onPlotBack}
            style={{
              display: 'flex', alignItems: 'center', gap: 5,
              background: 'none', border: 'none', padding: 0,
              fontFamily: 'var(--font-body)', fontSize: 11,
              letterSpacing: '0.08em', textTransform: 'uppercase',
              color: 'var(--n-500)', cursor: 'pointer', marginBottom: 6, maxWidth: '100%',
            }}
          >
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>← {project.name}</span>
          </button>
          <h2 style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: 'clamp(20px, 5.5vw, 26px)', lineHeight: 1, textTransform: 'uppercase', margin: 0, color: 'var(--ink)' }}>
            Plot {plot.identifier}
          </h2>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 9 }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7, padding: '4px 11px', borderRadius: 999, background: `color-mix(in srgb, ${statusColor} 14%, #fff)` }}>
              <span style={{ width: 7, height: 7, borderRadius: '50%', background: statusColor }} />
              <span style={{ fontFamily: 'var(--font-body)', fontSize: 12, fontWeight: 600, color: statusColor }}>
                {STATUS_LABEL[plot.status] ?? plot.status}
              </span>
            </span>
            {plot.phaseName && (
              <span style={{ fontFamily: 'var(--font-body)', fontSize: 11, padding: '4px 10px', borderRadius: 999, background: 'var(--n-100)', color: 'var(--n-500)', letterSpacing: '0.04em' }}>
                {plot.phaseName}
              </span>
            )}
          </div>
        </div>
        <CloseButton onClose={onClose} />
      </div>

      {/* Specs (scrollable if expanded) */}
      <div style={{ flex: 1, overflowY: 'auto', WebkitOverflowScrolling: 'touch', padding: '16px 20px', display: 'flex', flexDirection: 'column', gap: 14 }}>
        <PlotSpecGrid specs={specs} />
        {plot.totalPrice != null && (
          <PlotPricingLive plotId={plot.id} totalPrice={plot.totalPrice} areaSqft={plot.areaSqft} />
        )}
      </div>

      {/* CTA */}
      <div style={ctaWrap}>
        <div style={{ display: 'flex', gap: 10 }}>
          <Link
            href={`/${project.slug}/plot/${encodeURIComponent(plot.identifier)}`}
            style={{
              flex: 1, textAlign: 'center', padding: '13px 12px',
              background: 'transparent', color: 'var(--ink)',
              border: '1px solid var(--n-300)', borderRadius: 8,
              fontFamily: 'var(--font-body)', fontWeight: 500, fontSize: 14, textDecoration: 'none',
            }}
          >
            Full details ›
          </Link>
          <button
            onClick={onBookVisit}
            style={{
              flex: 1.4, display: 'flex', alignItems: 'center', justifyContent: 'center',
              padding: '13px 12px', background: 'var(--forest-deep)', color: '#fff',
              border: 'none', borderRadius: 8, fontFamily: 'var(--font-body)',
              fontWeight: 500, fontSize: 14, cursor: 'pointer',
            }}
          >
            Book visit
          </button>
        </div>
      </div>
    </>
  )
}

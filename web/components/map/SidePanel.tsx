'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { gsap } from 'gsap'
import Image from 'next/image'
import PlotPricingLive from '@/components/plot/PlotPricingLive'
import type { MapProject, PanelData, Landmark, SelectedPlot, ActiveRouteInfo } from './MaplibreMap'
import { haversineKm, formatDistKm } from '@/lib/geo'

const DIMENSION_SIDES: { key: 'north_ft' | 'east_ft' | 'south_ft' | 'west_ft'; label: string }[] = [
  { key: 'north_ft', label: 'N' },
  { key: 'east_ft', label: 'E' },
  { key: 'south_ft', label: 'S' },
  { key: 'west_ft', label: 'W' },
]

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
}

function formatPrice(price: number) {
  if (price >= 10000000) return `₹${(price / 10000000).toFixed(1)} Cr`
  if (price >= 100000) return `₹${(price / 100000).toFixed(1)} L`
  return `₹${price.toLocaleString('en-IN')}`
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

const Skeleton = ({ h = 56 }: { h?: number }) => (
  <div style={{
    height: h,
    borderRadius: 6,
    background: 'linear-gradient(90deg, var(--n-50), var(--n-100), var(--n-50))',
    backgroundSize: '200% 100%',
    animation: 'shimmer 1.3s infinite',
  }} />
)

export default function SidePanel({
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
}: Props) {
  const panelRef = useRef<HTMLDivElement>(null)
  const plotCardRef = useRef<HTMLDivElement>(null)
  const router = useRouter()
  const [collapsed, setCollapsed] = useState(false)

  useEffect(() => {
    if (!panelRef.current) return
    if (project) {
      gsap.fromTo(
        panelRef.current,
        { x: '100%', opacity: 0 },
        { x: 0, opacity: 1, duration: 0.32, ease: 'power2.out' }
      )
    }
  }, [project])

  useEffect(() => {
    if (!plotCardRef.current) return
    if (selectedPlot) {
      gsap.fromTo(
        plotCardRef.current,
        { x: 40, opacity: 0 },
        { x: 0, opacity: 1, duration: 0.22, ease: 'power2.out' }
      )
    }
  }, [selectedPlot])

  if (!project) return null

  return (
    <>
      <style>{`@keyframes shimmer { 0%{background-position:200% 0} 100%{background-position:-200% 0} }`}</style>
      <div
        ref={panelRef}
        style={{
          position: 'absolute',
          right: 0,
          top: 0,
          bottom: 0,
          width: collapsed ? 54 : 312,
          height: '100%',
          background: 'var(--surface)',
          boxShadow: 'var(--shadow-lg)',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'auto',
          zIndex: 30,
          transform: 'translateX(100%)',
          pointerEvents: 'auto',
          transition: 'width .32s cubic-bezier(0.16,1,0.3,1)',
          borderRadius: 0,
        }}
      >
        {/* Collapse / expand handle */}
        <button
          onClick={() => setCollapsed((c) => !c)}
          aria-label={collapsed ? 'Expand panel' : 'Minimise panel'}
          title={collapsed ? 'Expand' : 'Minimise'}
          style={{
            position: 'absolute', top: 12, left: 10, zIndex: 5,
            width: 30, height: 30, borderRadius: '50%', border: '1px solid var(--n-200)',
            background: 'color-mix(in srgb, var(--paper) 92%, transparent)', cursor: 'pointer',
            display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--ink)',
          }}
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" style={{ transform: collapsed ? 'rotate(180deg)' : 'none' }}>
            <path d="M9 6l6 6-6 6" />
          </svg>
        </button>

        {/* Collapsed rail */}
        {collapsed && (
          <div
            onClick={() => setCollapsed(false)}
            style={{
              position: 'absolute', inset: 0, zIndex: 4, cursor: 'pointer',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              background: 'var(--surface)',
            }}
          >
            <span style={{
              writingMode: 'vertical-rl', transform: 'rotate(180deg)',
              fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: 14,
              textTransform: 'uppercase', letterSpacing: '0.12em', color: 'var(--ink)',
              whiteSpace: 'nowrap',
            }}>
              {project.name}
            </span>
          </div>
        )}

        {/* Hero image */}
        <div style={{ position: 'relative', aspectRatio: '1.618', flexShrink: 0, background: 'var(--n-100)' }}>
          {project.thumbnail_url ? (
            <Image
              src={project.thumbnail_url}
              alt={project.name}
              fill
              style={{ objectFit: 'cover' }}
              unoptimized
            />
          ) : (
            <div style={{ width: '100%', height: '100%', background: 'var(--n-100)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <span style={{ fontFamily: 'var(--font-display)', fontSize: 10, letterSpacing: '0.12em', textTransform: 'uppercase', color: 'var(--n-500)' }}>
                {project.name}
              </span>
            </div>
          )}
          <button
            onClick={onClose}
            aria-label="Close"
            style={{
              position: 'absolute', top: 10, right: 10,
              width: 29, height: 29, borderRadius: '50%', border: 'none',
              background: 'color-mix(in srgb, var(--paper) 88%, transparent)',
              cursor: 'pointer', fontSize: 14, color: 'var(--ink)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
            }}
          >
            ✕
          </button>
        </div>

        {/* Scrollable body */}
        <div style={{ flex: 1, overflowY: 'auto', position: 'relative' }}>

          {selectedPlot ? (
            /* ── Plot detail card ────────────────────────────── */
            <div ref={plotCardRef} style={{ padding: '16px 26px' }}>
              {/* Back button */}
              <button
                onClick={onPlotBack}
                style={{
                  display: 'flex', alignItems: 'center', gap: 6,
                  background: 'none', border: 'none', padding: 0,
                  fontFamily: 'var(--font-body)', fontSize: 11,
                  letterSpacing: '0.08em', textTransform: 'uppercase',
                  color: 'var(--n-500)', cursor: 'pointer',
                }}
              >
                ← {project.name}
              </button>

              {/* Status + identifier */}
              <div style={{ marginTop: 16, marginBottom: 4, display: 'flex', alignItems: 'center', gap: 8 }}>
                <span style={{
                  width: 8, height: 8, borderRadius: '50%', flexShrink: 0,
                  background: STATUS_COLOR[selectedPlot.status] ?? '#9ca3af',
                }} />
                <span style={{
                  fontFamily: 'var(--font-body)', fontSize: 11,
                  letterSpacing: '0.1em', textTransform: 'uppercase',
                  color: STATUS_COLOR[selectedPlot.status] ?? '#9ca3af',
                  fontWeight: 600,
                }}>
                  {STATUS_LABEL[selectedPlot.status] ?? selectedPlot.status}
                </span>
                {selectedPlot.phaseName && (
                  <span style={{
                    fontFamily: 'var(--font-body)', fontSize: 10,
                    padding: '2px 8px', borderRadius: 999,
                    background: 'var(--n-100)', color: 'var(--n-500)',
                    letterSpacing: '0.06em',
                  }}>
                    {selectedPlot.phaseName}
                  </span>
                )}
              </div>
              <h3 style={{
                fontFamily: 'var(--font-display)', fontWeight: 700,
                fontSize: 'var(--t-h2)', textTransform: 'uppercase',
                lineHeight: 0.96, margin: '4px 0 20px', color: 'var(--ink)',
              }}>
                Plot {selectedPlot.identifier}
              </h3>

              {/* Dimensions */}
              {selectedPlot.widthFt && selectedPlot.depthFt && (
                <div style={{ background: 'var(--n-50)', borderRadius: 6, padding: 10, marginBottom: 10 }}>
                  <div style={{ fontSize: 10, letterSpacing: '0.1em', textTransform: 'uppercase', color: 'var(--n-500)', fontFamily: 'var(--font-body)' }}>Dimensions</div>
                  <div style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: 'var(--t-h3)', lineHeight: 1, marginTop: 5, color: 'var(--ink)' }}>
                    {selectedPlot.widthFt}×{selectedPlot.depthFt} <small style={{ fontSize: 10, fontWeight: 500, color: 'var(--n-500)' }}>ft</small>
                  </div>
                </div>
              )}

              {/* Facing */}
              {selectedPlot.facing && (
                <div style={{ background: 'var(--n-50)', borderRadius: 6, padding: 10, marginBottom: 10 }}>
                  <div style={{ fontSize: 10, letterSpacing: '0.1em', textTransform: 'uppercase', color: 'var(--n-500)', fontFamily: 'var(--font-body)' }}>Facing</div>
                  <div style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: 'var(--t-h3)', lineHeight: 1, marginTop: 5, color: 'var(--ink)' }}>
                    {selectedPlot.facing}
                  </div>
                </div>
              )}

              {/* Site dimension N/E/S/W */}
              {selectedPlot.siteDimension && DIMENSION_SIDES.some((s) => selectedPlot.siteDimension?.[s.key] != null) && (
                <div style={{ marginBottom: 10 }}>
                  <div style={{ fontSize: 10, letterSpacing: '0.1em', textTransform: 'uppercase', color: 'var(--n-500)', fontFamily: 'var(--font-body)', marginBottom: 6 }}>Site dimension (ft)</div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6 }}>
                    {DIMENSION_SIDES.filter((s) => selectedPlot.siteDimension?.[s.key] != null).map((s) => (
                      <div key={s.key} style={{ background: 'var(--n-50)', borderRadius: 6, padding: '6px 4px', textAlign: 'center' }}>
                        <div style={{ fontSize: 9, color: 'var(--n-500)', fontFamily: 'var(--font-body)' }}>{s.label}</div>
                        <div style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: 13, color: 'var(--ink)' }}>{selectedPlot.siteDimension![s.key]}</div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Area */}
              <div style={{ background: 'var(--n-50)', borderRadius: 6, padding: 10 }}>
                <div style={{ fontSize: 10, letterSpacing: '0.1em', textTransform: 'uppercase', color: 'var(--n-500)', fontFamily: 'var(--font-body)' }}>Area</div>
                <div style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: 'var(--t-h3)', lineHeight: 1, marginTop: 5, color: 'var(--ink)' }}>
                  {selectedPlot.areaSqft
                    ? <>{selectedPlot.areaSqft.toLocaleString('en-IN')} <small style={{ fontSize: 10, fontWeight: 500, color: 'var(--n-500)' }}>sqft</small></>
                    : '—'}
                </div>
              </div>

              {/* Pricing — with additional-charges dropdown */}
              {selectedPlot.totalPrice != null && (
                <div style={{ marginTop: 10 }}>
                  <div style={{ fontSize: 10, letterSpacing: '0.1em', textTransform: 'uppercase', color: 'var(--n-500)', fontFamily: 'var(--font-body)', marginBottom: 7 }}>Pricing</div>
                  <PlotPricingLive plotId={selectedPlot.id} totalPrice={selectedPlot.totalPrice} areaSqft={selectedPlot.areaSqft} />
                </div>
              )}
            </div>
          ) : (
            /* ── Project info ────────────────────────────────── */
            <>
              <div style={{ padding: '16px 26px 0' }}>
                <div style={{
                  fontFamily: 'var(--font-body)',
                  fontSize: 10,
                  letterSpacing: '0.22em',
                  textTransform: 'uppercase',
                  color: 'var(--indian-red)',
                  fontWeight: 700,
                }}>
                  By {companyName}
                </div>
                <h2 style={{
                  fontFamily: 'var(--font-display)',
                  fontWeight: 700,
                  fontSize: 'var(--t-h2)',
                  lineHeight: 0.96,
                  textTransform: 'uppercase',
                  margin: '3px 0 6px',
                  color: 'var(--ink)',
                }}>
                  {project.name}
                </h2>
              </div>

              {loading ? (
                <div style={{ padding: '16px 26px', display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                    <Skeleton /><Skeleton />
                  </div>
                  <Skeleton h={11} />
                  <div style={{ display: 'flex', gap: 6 }}>
                    <Skeleton h={26} /><Skeleton h={26} /><Skeleton h={26} />
                  </div>
                </div>
              ) : (
                <>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, padding: '16px 26px 0' }}>
                    <div style={{ background: 'var(--n-50)', borderRadius: 6, padding: 10 }}>
                      <div style={{ fontSize: 10, letterSpacing: '0.1em', textTransform: 'uppercase', color: 'var(--n-500)', fontFamily: 'var(--font-body)' }}>Available</div>
                      <div style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: 'var(--t-h3)', lineHeight: 1, marginTop: 5, color: 'var(--ink)' }}>
                        {data?.availableCount ?? 0}{' '}
                        <small style={{ fontSize: 11, fontWeight: 500, color: 'var(--n-500)' }}>plots</small>
                      </div>
                    </div>
                    <div style={{ background: 'var(--n-50)', borderRadius: 6, padding: 10 }}>
                      <div style={{ fontSize: 10, letterSpacing: '0.1em', textTransform: 'uppercase', color: 'var(--n-500)', fontFamily: 'var(--font-body)' }}>Starting price</div>
                      <div style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: 'var(--t-h3)', lineHeight: 1, marginTop: 5, color: 'var(--ink)' }}>
                        {data?.startingPrice ? formatPrice(data.startingPrice) : '—'}
                      </div>
                    </div>
                  </div>

                  {project.brochure_url && (
                    <div style={{ padding: '16px 26px 0' }}>
                      <a
                        href={project.brochure_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{
                          display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
                          padding: '10px 12px',
                          background: 'var(--n-50)', color: 'var(--ink)',
                          border: '1px solid var(--n-200)', borderRadius: 4,
                          fontFamily: 'var(--font-body)', fontWeight: 500, fontSize: 12,
                          textDecoration: 'none', cursor: 'pointer',
                        }}
                      >
                        <svg width="14" height="14" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 14.25v-2.625a3.375 3.375 0 00-3.375-3.375h-1.5A1.125 1.125 0 0113.5 7.125v-1.5a3.375 3.375 0 00-3.375-3.375H8.25m2.25 0H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 00-9-9z" />
                        </svg>
                        View brochure
                      </a>
                    </div>
                  )}

                  {landmarks.length > 0 && (
                    <div style={{ padding: '16px 26px 0' }}>
                      <div style={{ fontSize: 10, letterSpacing: '0.12em', textTransform: 'uppercase', color: 'var(--n-500)', fontFamily: 'var(--font-body)', marginBottom: 8 }}>
                        Nearby · tap for route
                      </div>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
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
                                fontSize: 11,
                                fontWeight: 500,
                                padding: '5px 10px',
                                borderRadius: 999,
                                border: `1px solid ${isActive ? 'var(--forest-green)' : 'var(--n-300)'}`,
                                background: isActive ? 'var(--forest-green)' : 'var(--surface)',
                                color: isActive ? '#fff' : 'var(--n-600)',
                                cursor: 'pointer',
                                transition: 'all .15s',
                              }}
                            >
                              {lm.name}{dist ? <span style={{ opacity: 0.65, marginLeft: 5 }}>· {dist}</span> : null}
                            </button>
                          )
                        })}
                      </div>
                    </div>
                  )}
                </>
              )}
            </>
          )}
        </div>

        {/* Footer CTA */}
        {!loading && (
          <div style={{
            padding: '16px 26px',
            borderTop: '1px solid var(--n-100)',
            display: 'flex',
            gap: 10,
            flexShrink: 0,
          }}>
            <button
              onClick={() => router.push(`/book?project=${encodeURIComponent(project.slug)}`)}
              style={{
                flex: 1,
                padding: '10px 12px',
                background: 'transparent',
                color: 'var(--ink)',
                border: '1px solid var(--n-300)',
                borderRadius: 4,
                fontFamily: 'var(--font-body)',
                fontWeight: 500,
                fontSize: 12,
                cursor: 'pointer',
                transition: 'border-color .15s',
              }}
            >
              Book visit
            </button>
            <button
              onClick={
                selectedPlot
                  ? () => router.push(`/${encodeURIComponent(project.slug)}/plot/${encodeURIComponent(selectedPlot.identifier)}`)
                  : onViewSitePlan
              }
              style={{
                flex: 1.618,
                padding: '10px 12px',
                background: 'var(--forest-deep)',
                color: '#fff',
                border: 'none',
                borderRadius: 4,
                fontFamily: 'var(--font-body)',
                fontWeight: 500,
                fontSize: 12,
                cursor: 'pointer',
                transition: 'background .18s',
              }}
            >
              {selectedPlot ? 'Full details ›' : 'View site plan ›'}
            </button>
          </div>
        )}
      </div>
    </>
  )
}

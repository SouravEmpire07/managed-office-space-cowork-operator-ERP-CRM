'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { createBrowserClient } from '@/lib/supabase/client'
import FilterBar, { STATUS_COLOR, areaBucketKey, sortAreaBuckets, priceScale, type StatusCounts } from './FilterBar'
import PlotPopup from './PlotPopup'
import { normalizePolygon, roundedPolygonPath } from './geometry'
import { dimensionKey, type PlotStatus, type SitePlanPlot, type SitePlanProject } from './types'
import { V1_SCHEMA } from '@/lib/supabase/schema'

interface Props {
  project: SitePlanProject
  plots: SitePlanPlot[]
  logoDark?: string | null
  logoWhite?: string | null
  xsquaredLogo?: string | null
}

type Point = { x: number; y: number }
type Size = { w: number; h: number }
type Transform = { scale: number; x: number; y: number; pitch: number; bearing: number }
type DragState =
  | { mode: 'pan'; pointerId: number; start: Point; origin: Point }
  | { mode: 'angle'; pointerId: number; start: Point; pitch: number; bearing: number }
type TouchGesture =
  | { mode: 'touch-pan'; pointerId: number; start: Point; origin: Point }
  | { mode: 'pinch'; startDist: number; startAngle: number; startMid: Point; origin: { scale: number; x: number; y: number; bearing: number } }

// Brand green field the plan floats on (radial for depth, honouring #0B7044).
const VIEW_BG = 'radial-gradient(135% 125% at 50% 38%, #0f8a56 0%, #0B7044 46%, #073c25 100%)'
const VIEW_PADDING = 64
const VIEW_PADDING_MOBILE = 28
const MIN_IMAGE_SIZE = 1
const MAX_ZOOM_MULTIPLIER = 6
// Corner radius (image-pixel space) for the aesthetic rounded plot polygons.
const PLOT_CORNER_RADIUS = 13

// CSS perspective distance for the tilt. MUST match the viewport's `perspective`
// style so our custom hit-test unprojects with the same camera the browser renders.
const PERSPECTIVE = 1400

export default function SitePlanViewer({
  project,
  plots,
  logoDark = null,
  xsquaredLogo = null,
}: Props) {
  const viewportRef = useRef<HTMLDivElement>(null)
  const dragRef = useRef<DragState | null>(null)
  const pointersRef = useRef<Map<number, Point>>(new Map())
  const touchRef = useRef<TouchGesture | null>(null)
  const tapRef = useRef<{ x: number; y: number; moved: boolean; plotId: string | null } | null>(null)
  const tooltipRef = useRef<HTMLDivElement>(null)
  const router = useRouter()
  const [isMobile, setIsMobile] = useState(false)

  // Use the image's REAL natural dimensions (measured on load) as the coordinate
  // box so it never displays stretched — the stored site_plan_width/height can be
  // wrong/swapped relative to the actual file. For correctly-configured projects
  // the natural dims equal the stored dims, so nothing changes.
  const [naturalDims, setNaturalDims] = useState<{ w: number; h: number } | null>(null)
  const imageW = Math.max(naturalDims?.w || project.imgW || MIN_IMAGE_SIZE, MIN_IMAGE_SIZE)
  const imageH = Math.max(naturalDims?.h || project.imgH || MIN_IMAGE_SIZE, MIN_IMAGE_SIZE)

  const [viewport, setViewport] = useState<Size>({ w: 0, h: 0 })
  const [transform, setTransform] = useState<Transform>({ scale: 1, x: 0, y: 0, pitch: 0, bearing: 0 })
  // Live mirror of transform for use inside timers/rAF without stale closures.
  const transformRef = useRef(transform)
  useEffect(() => { transformRef.current = transform }, [transform])
  // Rubber-band snap-back: a peek below fill springs back to fill on release.
  const snapRafRef = useRef(0)
  const snapTimerRef = useRef(0)
  const [ready, setReady] = useState(false)
  const [showHint, setShowHint] = useState(true)
  const [activePhase, setActivePhase] = useState('all')
  const [activeStatus, setActiveStatus] = useState('all')
  const [activeSize, setActiveSize] = useState('all')
  const [activeArea, setActiveArea] = useState('all')
  const [activeFacing, setActiveFacing] = useState('all')
  const [priceRange, setPriceRange] = useState<[number, number]>([0, Infinity])
  const [hoveredPlotId, setHoveredPlotId] = useState<string | null>(null)
  const [selectedPlot, setSelectedPlot] = useState<SitePlanPlot | null>(null)

  // Detect mobile on mount
  useEffect(() => {
    setIsMobile(window.innerWidth < 768)
    const handleResize = () => setIsMobile(window.innerWidth < 768)
    window.addEventListener('resize', handleResize)
    return () => window.removeEventListener('resize', handleResize)
  }, [])

  const [statusById, setStatusById] = useState<Record<string, PlotStatus>>(() => {
    const m: Record<string, PlotStatus> = {}
    for (const p of plots) m[p.id] = p.status
    return m
  })

  const padding = isMobile ? VIEW_PADDING_MOBILE : VIEW_PADDING

  // FIT (contain): the whole plan with breathing room — the intro's starting frame,
  // and how far out the user may zoom (revealing the green field).
  const fitScale = useMemo(() => {
    if (!viewport.w || !viewport.h) return 1
    return Math.min(
      (viewport.w - padding * 2) / imageW,
      (viewport.h - padding * 2) / imageH,
    )
  }, [imageH, imageW, viewport.h, viewport.w, padding])

  // COVER (fill): the RESTING view — the plan fills the window so no background
  // shows, even if that crops the plan. The intro animates fit → cover.
  const coverScale = useMemo(() => {
    if (!viewport.w || !viewport.h) return 1
    return Math.max(viewport.w / imageW, viewport.h / imageH)
  }, [imageH, imageW, viewport.h, viewport.w])

  const minScale = Math.max(fitScale * 0.6, 0.02)
  const defaultScale = coverScale
  const maxScale = Math.max(coverScale * MAX_ZOOM_MULTIPLIER, coverScale + 0.01)

  const clampTransform = useCallback((next: Transform): Transform => {
    if (!viewport.w || !viewport.h) return next

    const scale = Math.min(Math.max(next.scale, minScale), maxScale)
    const scaledW = imageW * scale
    const scaledH = imageH * scale

    let x = next.x
    let y = next.y

    if (scaledW <= viewport.w) {
      x = (viewport.w - scaledW) / 2
    } else {
      x = Math.min(0, Math.max(viewport.w - scaledW, x))
    }

    if (scaledH <= viewport.h) {
      y = (viewport.h - scaledH) / 2
    } else {
      y = Math.min(0, Math.max(viewport.h - scaledH, y))
    }

    return { ...next, scale, x, y }
  }, [imageH, imageW, maxScale, minScale, viewport.h, viewport.w])

  const resetView = useCallback(() => {
    // Open flat (pitch 0) so the fill is a clean, edge-to-edge render. The user
    // can still tilt afterwards by dragging.
    setTransform(clampTransform({ scale: defaultScale, x: 0, y: 0, pitch: 0, bearing: 0 }))
  }, [clampTransform, defaultScale])

  useEffect(() => {
    const el = viewportRef.current
    if (!el) return

    const updateSize = () => {
      const rect = el.getBoundingClientRect()
      setViewport({ w: rect.width, h: rect.height })
    }

    updateSize()
    const observer = new ResizeObserver(updateSize)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  // Intro: cinematic zoom from the WHOLE plan (fit) into the resting FILL (cover),
  // center-anchored, ease-out. Runs when the viewport is first known (and again on
  // a real resize — rare, and a fresh zoom is fine). No persistent "done" ref,
  // because React StrictMode's double-invoke would leave it set and skip the
  // animation. Deps are stable primitives so it doesn't re-run spuriously.
  useEffect(() => {
    if (!viewport.w || !viewport.h) return
    const cover = Math.max(viewport.w / imageW, viewport.h / imageH)
    const fit = Math.min((viewport.w - padding * 2) / imageW, (viewport.h - padding * 2) / imageH)
    const cx = imageW / 2
    const cy = imageH / 2
    const frame = (s: number): Transform => ({
      scale: s,
      x: viewport.w / 2 - cx * s,
      y: viewport.h / 2 - cy * s,
      pitch: 0,
      bearing: 0,
    })

    setReady(true)

    const reduce =
      typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    if (reduce || cover <= fit) {
      setTransform(frame(cover))
      return
    }

    setTransform(frame(fit))
    let raf = 0
    const start = performance.now()
    const dur = 1800
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / dur)
      const e = 1 - Math.pow(1 - t, 3) // easeOutCubic
      setTransform(frame(fit + (cover - fit) * e))
      if (t < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [viewport.w, viewport.h, imageW, imageH, padding])

  const plotItems = useMemo(() => {
    const phaseSet = new Set<string>()
    const sizeSet = new Set<string>()
    const areaBucketSet = new Set<string>()
    const facingSet = new Set<string>()
    let maxPrice = 0

    const items = plots.flatMap((plot) => {
      const coords = normalizePolygon(plot.polygon_coordinates, imageW, imageH)
      if (!coords) return []

      const phase = plot.phase_name?.trim() || null
      const dim = dimensionKey(plot.width_ft, plot.depth_ft)
      const areaBucket = areaBucketKey(plot.area_sqft)
      if (phase) phaseSet.add(phase)
      if (dim) sizeSet.add(dim)
      if (areaBucket) areaBucketSet.add(areaBucket)
      if (plot.facing) facingSet.add(plot.facing)
      if (plot.total_price != null) maxPrice = Math.max(maxPrice, plot.total_price)

      return [{
        plot,
        coords,
        points: coords.map(([x, y]) => `${x},${y}`).join(' '),
        phase,
        dimension: dim,
        areaBucket,
      }]
    })

    return {
      items,
      phases: [...phaseSet].sort((a, b) => a.localeCompare(b, undefined, { numeric: true })),
      sizes: [...sizeSet].sort((a, b) => a.localeCompare(b, undefined, { numeric: true })),
      areas: sortAreaBuckets([...areaBucketSet]),
      facings: [...facingSet],
      maxPrice,
    }
  }, [imageH, imageW, plots])

  const { ceil: priceCeil, step: priceStep } = priceScale(plotItems.maxPrice)
  const priceFilterActive = priceRange[0] > 0 || priceRange[1] < priceCeil

  const counts: StatusCounts = useMemo(() => {
    const c = { available: 0, booked: 0, sold: 0, blocked: 0, negotiation: 0, total: 0 }
    for (const p of plots) {
      const s = statusById[p.id] ?? p.status
      c[s]++
      c.total++
    }
    return c
  }, [plots, statusById])

  const plotById = useMemo(() => {
    const m = new Map<string, SitePlanPlot>()
    for (const p of plots) m.set(p.id, p)
    return m
  }, [plots])

  const selectedPlotWithStatus = selectedPlot
    ? { ...selectedPlot, status: statusById[selectedPlot.id] ?? selectedPlot.status }
    : null

  useEffect(() => {
    const supabase = createBrowserClient()
    const channel = supabase
      .channel(`siteplan-${project.id}`)
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: V1_SCHEMA, table: 'plots', filter: `project_id=eq.${project.id}` },
        (payload) => {
          const row = payload.new as { id: string; status: PlotStatus }
          if (!row?.id) return
          setStatusById((prev) => (prev[row.id] === row.status ? prev : { ...prev, [row.id]: row.status }))
        }
      )
      .subscribe()

    return () => {
      channel.unsubscribe()
      supabase.removeChannel(channel)
    }
  }, [project.id])

  useEffect(() => {
    if (!showHint) return
    const t = setTimeout(() => setShowHint(false), 5000)
    return () => clearTimeout(t)
  }, [showHint])

  function handleWheel(e: WheelEvent) {
    e.preventDefault()
    e.stopPropagation()
    setShowHint(false)
    cancelSnap()

    const rect = viewportRef.current!.getBoundingClientRect()
    const cursor = { x: e.clientX - rect.left, y: e.clientY - rect.top }
    const zoomFactor = Math.exp(-e.deltaY * 0.0012)
    const nextScale = Math.min(Math.max(transform.scale * zoomFactor, minScale), maxScale)
    const imagePoint = {
      x: (cursor.x - transform.x) / transform.scale,
      y: (cursor.y - transform.y) / transform.scale,
    }

    setTransform(clampTransform({
      scale: nextScale,
      x: cursor.x - imagePoint.x * nextScale,
      y: cursor.y - imagePoint.y * nextScale,
      pitch: transform.pitch,
      bearing: transform.bearing,
    }))

    // When the wheel settles, spring back up to fill if we peeked past it.
    scheduleSnapBack()
  }

  // React binds onWheel PASSIVELY at the root, so e.preventDefault() inside a
  // React wheel handler is a no-op that also logs "Unable to preventDefault
  // inside passive event listener" on every tick. Bind a NATIVE non-passive
  // listener instead (same workaround as MaplibreMap's container).
  const onWheelRef = useRef<(e: WheelEvent) => void>(() => {})
  onWheelRef.current = handleWheel
  useEffect(() => {
    const el = viewportRef.current
    if (!el) return
    const listener = (e: WheelEvent) => onWheelRef.current(e)
    el.addEventListener('wheel', listener, { passive: false })
    return () => el.removeEventListener('wheel', listener)
  }, [])

  // Distance / twist-angle / midpoint between the two active touch pointers.
  function twoPointerMetrics() {
    const pts = [...pointersRef.current.values()]
    const a = pts[0]
    const b = pts[1]
    const dx = b.x - a.x
    const dy = b.y - a.y
    return {
      dist: Math.hypot(dx, dy),
      angle: (Math.atan2(dy, dx) * 180) / Math.PI,
      mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
    }
  }

  // (Re)start a touch gesture based on how many fingers are currently down.
  function startTouchGesture(el: HTMLElement) {
    const count = pointersRef.current.size
    if (count === 1) {
      const id = [...pointersRef.current.keys()][0]
      const p = pointersRef.current.get(id)!
      touchRef.current = {
        mode: 'touch-pan',
        pointerId: id,
        start: { x: p.x, y: p.y },
        origin: { x: transform.x, y: transform.y },
      }
    } else if (count >= 2) {
      const rect = el.getBoundingClientRect()
      const m = twoPointerMetrics()
      touchRef.current = {
        mode: 'pinch',
        startDist: m.dist,
        startAngle: m.angle,
        startMid: { x: m.mid.x - rect.left, y: m.mid.y - rect.top },
        origin: { scale: transform.scale, x: transform.x, y: transform.y, bearing: transform.bearing },
      }
    }
  }

  // Custom hit-testing. The plan is drawn with a CSS 3D perspective tilt, and the
  // browser's native pointer hit-test (e.target) is unreliable on the receding
  // half of the tilt — top-row plots become unclickable at any non-zero pitch.
  // So we unproject the screen point through the exact transform chain
  // (perspective · translate · scale · rotateX · rotateZ) back to image space and
  // run point-in-polygon ourselves. Works at every angle, like MapLibre's picking.
  function localPointFromClient(clientX: number, clientY: number): Point | null {
    const vp = viewportRef.current
    if (!vp) return null
    const rect = vp.getBoundingClientRect()
    const vx = clientX - rect.left
    const vy = clientY - rect.top
    const M = planMatrix(transform, imageW, imageH, rect.width, rect.height)
    // Solve perspective-projected M·(x,y,0,1) == (vx,vy) for image-space (x,y).
    const A = M[0] - vx * M[12]
    const B = M[1] - vx * M[13]
    const C = vx * M[15] - M[3]
    const D = M[4] - vy * M[12]
    const E = M[5] - vy * M[13]
    const F = vy * M[15] - M[7]
    const det = A * E - B * D
    if (Math.abs(det) < 1e-9) return null
    return { x: (C * E - B * F) / det, y: (A * F - C * D) / det }
  }

  function plotIdAtPoint(clientX: number, clientY: number): string | null {
    // Primary: let the BROWSER do the picking, exactly like the MapLibre map view.
    // The rotate div is flat (coplanar img + SVG), so Chrome composites the
    // polygons into ONE projected plane and hit-tests them correctly at EVERY
    // tilt angle via elementFromPoint — no hand-rolled 3D math that could drift
    // from the real render. (Per-polygon native hit-testing only failed earlier
    // because preserve-3d kept each polygon as a separate, mis-tested 3D layer.)
    if (typeof document !== 'undefined') {
      const el = document.elementFromPoint(clientX, clientY)
      const hit = el?.closest('[data-plot-id]')
      const id = hit?.getAttribute('data-plot-id')
      if (id) return id
    }

    // Fallback: geometric un-projection through the exact transform chain, for
    // any browser that returns nothing on the receding half of the tilt.
    const p = localPointFromClient(clientX, clientY)
    if (!p) return null
    const items = plotItems.items
    // Topmost-first: the last-drawn polygon wins where they overlap.
    for (let i = items.length - 1; i >= 0; i--) {
      if (pointInPolygon(p.x, p.y, items[i].coords)) return items[i].plot.id
    }
    return null
  }

  // Mouse hover highlight + tooltip, also driven by the custom hit-test so it
  // tracks plots across the whole tilted surface (not just the front half).
  function updateHover(clientX: number, clientY: number) {
    const id = plotIdAtPoint(clientX, clientY)
    setHoveredPlotId((prev) => (prev === id ? prev : id))
    const tip = tooltipRef.current
    const vp = viewportRef.current
    if (!tip || !vp) return
    const plot = id ? plotById.get(id) : null
    if (!plot) { tip.style.opacity = '0'; return }
    const dim = plot.width_ft && plot.depth_ft ? ` - ${plot.width_ft}x${plot.depth_ft}` : ''
    // plot_identifier is admin-entered — escape before innerHTML (dim is numeric).
    const safeId = String(plot.plot_identifier).replace(/[&<>"']/g, (c) =>
      c === '&' ? '&amp;' : c === '<' ? '&lt;' : c === '>' ? '&gt;' : c === '"' ? '&quot;' : '&#39;'
    )
    tip.innerHTML = `<b>Plot ${safeId}</b>${dim}`
    tip.style.opacity = '1'
    const rect = vp.getBoundingClientRect()
    tip.style.left = `${clientX - rect.left}px`
    tip.style.top = `${clientY - rect.top - 14}px`
  }

  function handlePointerDown(e: React.PointerEvent<HTMLDivElement>) {
    setShowHint(false)
    cancelSnap()

    // ── Touch: 1 finger = pan/tap, 2 fingers = pinch-zoom + twist-rotate ──
    if (e.pointerType === 'touch') {
      try { e.currentTarget.setPointerCapture(e.pointerId) } catch { /* no active pointer (synthetic/edge) */ }
      pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
      // A single finger that barely moves is a tap → select the plot under it.
      // A second finger (pinch) or any drag cancels the tap candidate.
      tapRef.current = pointersRef.current.size === 1
        ? { x: e.clientX, y: e.clientY, moved: false, plotId: plotIdAtPoint(e.clientX, e.clientY) }
        : null
      startTouchGesture(e.currentTarget)
      return
    }

    // ── Mouse / pen: left = pan + click-select, right = tilt/rotate ──
    if (e.button !== 0 && e.button !== 2) return
    try { e.currentTarget.setPointerCapture(e.pointerId) } catch { /* no active pointer (synthetic/edge) */ }
    if (e.button === 2) {
      tapRef.current = null
      dragRef.current = {
        mode: 'angle',
        pointerId: e.pointerId,
        start: { x: e.clientX, y: e.clientY },
        pitch: transform.pitch,
        bearing: transform.bearing,
      }
    } else {
      tapRef.current = { x: e.clientX, y: e.clientY, moved: false, plotId: plotIdAtPoint(e.clientX, e.clientY) }
      dragRef.current = {
        mode: 'pan',
        pointerId: e.pointerId,
        start: { x: e.clientX, y: e.clientY },
        origin: { x: transform.x, y: transform.y },
      }
    }
  }

  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    // ── Touch gestures ──
    if (e.pointerType === 'touch') {
      if (!pointersRef.current.has(e.pointerId)) return
      pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
      // Cancel the tap candidate once the finger travels past a small threshold.
      if (tapRef.current && !tapRef.current.moved) {
        if (Math.hypot(e.clientX - tapRef.current.x, e.clientY - tapRef.current.y) > 10) {
          tapRef.current.moved = true
        }
      }
      const g = touchRef.current
      if (!g) return

      if (g.mode === 'pinch' && pointersRef.current.size >= 2) {
        const rect = e.currentTarget.getBoundingClientRect()
        const m = twoPointerMetrics()
        const mid = { x: m.mid.x - rect.left, y: m.mid.y - rect.top }
        const scaleFactor = m.dist / (g.startDist || 1)
        const nextScale = Math.min(Math.max(g.origin.scale * scaleFactor, minScale), maxScale)
        // Keep the image point under the initial finger-midpoint anchored as we zoom.
        const imagePoint = {
          x: (g.startMid.x - g.origin.x) / g.origin.scale,
          y: (g.startMid.y - g.origin.y) / g.origin.scale,
        }
        setTransform((current) => clampTransform({
          scale: nextScale,
          x: mid.x - imagePoint.x * nextScale,
          y: mid.y - imagePoint.y * nextScale,
          pitch: current.pitch,
          bearing: g.origin.bearing + (m.angle - g.startAngle),
        }))
        return
      }

      if (g.mode === 'touch-pan' && pointersRef.current.size === 1) {
        const p = pointersRef.current.get(e.pointerId)!
        setTransform((current) => clampTransform({
          ...current,
          x: g.origin.x + p.x - g.start.x,
          y: g.origin.y + p.y - g.start.y,
        }))
      }
      return
    }

    // ── Mouse / pen ──
    const drag = dragRef.current
    if (!drag || drag.pointerId !== e.pointerId) {
      // Not dragging → run the hover hit-test so highlight/tooltip follow the cursor.
      if (e.pointerType === 'mouse') updateHover(e.clientX, e.clientY)
      return
    }

    // Cancel the click-to-select candidate once the cursor moves past a threshold.
    if (tapRef.current && !tapRef.current.moved) {
      if (Math.hypot(e.clientX - tapRef.current.x, e.clientY - tapRef.current.y) > 6) {
        tapRef.current.moved = true
      }
    }

    if (drag.mode === 'angle') {
      const dx = e.clientX - drag.start.x
      const dy = e.clientY - drag.start.y
      setTransform((current) => ({
        ...current,
        pitch: Math.min(62, Math.max(0, drag.pitch - dy * 0.22)),
        bearing: drag.bearing + dx * 0.22,
      }))
      return
    }

    setTransform((current) => clampTransform({
      ...current,
      x: drag.origin.x + e.clientX - drag.start.x,
      y: drag.origin.y + e.clientY - drag.start.y,
    }))
  }

  // A tap/click that didn't move and landed on a plot → open that plot.
  function selectTappedPlot() {
    if (tapRef.current && !tapRef.current.moved && tapRef.current.plotId) {
      const plot = plotById.get(tapRef.current.plotId)
      if (plot) setSelectedPlot(plot)
    }
  }

  function endDrag(e: React.PointerEvent<HTMLDivElement>) {
    if (e.pointerType === 'touch') {
      pointersRef.current.delete(e.pointerId)
      if (pointersRef.current.size === 0) {
        selectTappedPlot()
        tapRef.current = null
        touchRef.current = null
        snapToCover() // all fingers up → spring back to fill if peeked out
      } else if (pointersRef.current.size === 1) {
        // Drop from 2→1 fingers: hand off to a fresh pan with the remaining finger
        // (using current transform as origin) so the view doesn't jump.
        tapRef.current = null
        startTouchGesture(e.currentTarget)
      }
      return
    }

    // ── Mouse / pen ──
    const drag = dragRef.current
    if (drag?.pointerId === e.pointerId) dragRef.current = null
    selectTappedPlot()
    tapRef.current = null
    snapToCover() // release → spring back to fill if peeked out
  }

  function tiltBy(delta: number) {
    setTransform((current) => clampTransform({
      ...current,
      pitch: Math.min(62, Math.max(0, current.pitch + delta)),
    }))
  }

  function cancelSnap() {
    cancelAnimationFrame(snapRafRef.current)
    window.clearTimeout(snapTimerRef.current)
  }

  // Spring the view back to FILL (cover) after a zoom-out peek, so the green
  // background is only ever a transient glimpse. Center-anchored, ease-out.
  function snapToCover() {
    if (!viewport.w || !viewport.h) return
    const cur = transformRef.current
    if (cur.scale >= coverScale - 0.001) return
    cancelAnimationFrame(snapRafRef.current)
    const cx = imageW / 2
    const cy = imageH / 2
    const from = { scale: cur.scale, x: cur.x, y: cur.y }
    const to = {
      scale: coverScale,
      x: viewport.w / 2 - cx * coverScale,
      y: viewport.h / 2 - cy * coverScale,
    }
    const start = performance.now()
    const dur = 340
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / dur)
      const e = 1 - Math.pow(1 - t, 3)
      setTransform((prev) => ({
        ...prev,
        scale: from.scale + (to.scale - from.scale) * e,
        x: from.x + (to.x - from.x) * e,
        y: from.y + (to.y - from.y) * e,
      }))
      if (t < 1) snapRafRef.current = requestAnimationFrame(step)
    }
    snapRafRef.current = requestAnimationFrame(step)
  }

  function scheduleSnapBack() {
    window.clearTimeout(snapTimerRef.current)
    snapTimerRef.current = window.setTimeout(snapToCover, 200)
  }

  function zoomBy(multiplier: number) {
    if (!viewport.w || !viewport.h) return
    const center = { x: viewport.w / 2, y: viewport.h / 2 }
    // Buttons never rest below FILL — they floor at coverScale.
    const nextScale = Math.min(Math.max(transform.scale * multiplier, coverScale), maxScale)
    const imagePoint = {
      x: (center.x - transform.x) / transform.scale,
      y: (center.y - transform.y) / transform.scale,
    }
    setTransform(clampTransform({
      scale: nextScale,
      x: center.x - imagePoint.x * nextScale,
      y: center.y - imagePoint.y * nextScale,
      pitch: transform.pitch,
      bearing: transform.bearing,
    }))
  }

  function handleShare() {
    const url = typeof window !== 'undefined' ? window.location.href : ''
    if (navigator.share) { navigator.share({ title: `${project.name} - Site Plan`, url }).catch(() => {}) }
    else if (navigator.clipboard) { navigator.clipboard.writeText(url).catch(() => {}) }
  }

  function hideTooltip() {
    setHoveredPlotId(null)
    if (tooltipRef.current) tooltipRef.current.style.opacity = '0'
  }

  return (
    <div className="flex flex-col h-full">
      <div
        style={{
          height: isMobile ? 56 : 68, flexShrink: 0, display: 'flex', alignItems: 'center',
          justifyContent: 'space-between', padding: isMobile ? '0 12px' : '0 24px',
          background: 'var(--paper)', borderBottom: '1px solid var(--n-100)', zIndex: 40,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: isMobile ? 8 : 16, minWidth: 0, flex: 1 }}>
          <Link href={`/${project.slug}`} style={{ display: 'flex', alignItems: 'center', gap: 8, textDecoration: 'none', flexShrink: 0 }}>
            {logoDark && (
              <Image src={logoDark} alt="Logo" height={isMobile ? 20 : 28} width={isMobile ? 50 : 70} style={{ height: isMobile ? 20 : 28, width: 'auto' }} unoptimized />
            )}
            {xsquaredLogo && !isMobile && (
              <Image src={xsquaredLogo} alt="" height={20} width={70} style={{ height: 20, width: 'auto', borderLeft: '1px solid var(--n-300)', paddingLeft: 8 }} unoptimized />
            )}
          </Link>
          {!isMobile && (
            <div style={{ borderLeft: '1px solid var(--n-200)', paddingLeft: 16, minWidth: 0 }}>
              <div style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: 16, textTransform: 'uppercase', lineHeight: 1, color: 'var(--ink)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {project.name}
              </div>
              <div style={{ fontFamily: 'var(--font-body)', fontSize: 11, color: 'var(--n-500)', textTransform: 'uppercase', marginTop: 2 }}>
                Site Plan - Live availability
              </div>
            </div>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: isMobile ? 4 : 8 }}>
          {!isMobile && (
            <>
              <button onClick={handleShare} aria-label="Share" style={iconBtnStyle}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><circle cx="18" cy="5" r="3" /><circle cx="6" cy="12" r="3" /><circle cx="18" cy="19" r="3" /><path d="M8.6 13.5l6.8 4M15.4 6.5l-6.8 4" /></svg>
              </button>
              <Link href={`/${project.slug}/documents`} style={ghostBtnStyle}>Documents</Link>
              <Link href={`/map?project=${project.slug}`} style={ghostBtnStyle}>Map view</Link>
            </>
          )}

          {/* Mobile: compact icon buttons so every secondary action stays visible */}
          {isMobile && (
            <>
              <Link href={`/map?project=${project.slug}`} aria-label="Map view" style={{ ...iconBtnStyle, width: 34, height: 34 }}>
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round"><polygon points="1 6 1 22 8 18 16 22 23 18 23 2 16 6 8 2 1 6" /><line x1="8" y1="2" x2="8" y2="18" /><line x1="16" y1="6" x2="16" y2="22" /></svg>
              </Link>
              <Link href={`/${project.slug}/documents`} aria-label="Documents" style={{ ...iconBtnStyle, width: 34, height: 34 }}>
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><polyline points="14 2 14 8 20 8" /></svg>
              </Link>
              <button onClick={handleShare} aria-label="Share" style={{ ...iconBtnStyle, width: 34, height: 34 }}>
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round"><circle cx="18" cy="5" r="3" /><circle cx="6" cy="12" r="3" /><circle cx="18" cy="19" r="3" /><path d="M8.6 13.5l6.8 4M15.4 6.5l-6.8 4" /></svg>
              </button>
            </>
          )}

          <Link href={`/book?project=${project.slug}`} style={{ ...primaryBtnStyle, padding: isMobile ? '8px 12px' : '9px 18px', fontSize: isMobile ? 12 : 13 }}>
            {isMobile ? 'Visit' : 'Schedule visit'}
          </Link>
        </div>
      </div>

      <div
        ref={viewportRef}
        className="flex-1 relative overflow-hidden"
        data-lenis-prevent
        draggable={false}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onPointerLeave={hideTooltip}
        onDoubleClick={resetView}
        onContextMenu={(e) => e.preventDefault()}
        // Kill the browser's native drag-and-drop (the "ghost image" that appears
        // when a drag — especially a diagonal one — trips the native drag threshold
        // instead of panning). draggable=false on the <img> alone doesn't stop a
        // drag that originates on the viewport, so cancel it here for the subtree.
        onDragStart={(e) => e.preventDefault()}
        style={{
          background: VIEW_BG,
          touchAction: 'none',
          userSelect: 'none',
          WebkitUserSelect: 'none',
          cursor: dragRef.current?.mode === 'angle' ? 'grabbing' : dragRef.current ? 'grabbing' : 'grab',
          perspective: PERSPECTIVE,
        }}
      >
        <div
          style={{
            position: 'absolute',
            width: imageW * transform.scale,
            height: imageH * transform.scale,
            transformOrigin: '0 0',
            transform: `translate3d(${transform.x}px, ${transform.y}px, 0)`,
            transformStyle: 'preserve-3d',
          }}
        >
          <div
            style={{
              position: 'absolute',
              inset: 0,
              width: imageW,
              height: imageH,
              transformOrigin: '0 0',
              transform: `scale(${transform.scale})`,
              transformStyle: 'preserve-3d',
            }}
          >
            <div
              style={{
                position: 'absolute',
                inset: 0,
                width: imageW,
                height: imageH,
                transformOrigin: '50% 50%',
                transform: `rotateX(${transform.pitch}deg) rotateZ(${transform.bearing}deg)`,
                // MUST stay flat (no preserve-3d). The img + polygon SVG are coplanar,
                // so flattening looks identical but composites them into ONE projected
                // plane. With preserve-3d here, Chrome keeps each polygon as a separate
                // 3D layer and its native hit-test fails on the receding (top) half of
                // the rotateX tilt — making top-half plots unclickable. Flattening fixes
                // the hit-test while the outer/scale divs keep perspective on the tilt.
              }}
            >
              {project.imageUrl ? (
                <img
                  src={project.imageUrl}
                  alt={`${project.name} site plan`}
                  draggable={false}
                  onLoad={(e) => {
                    const { naturalWidth: w, naturalHeight: h } = e.currentTarget
                    if (w && h && (w !== naturalDims?.w || h !== naturalDims?.h)) setNaturalDims({ w, h })
                  }}
                  style={{
                    position: 'absolute', inset: 0, width: imageW, height: imageH,
                    userSelect: 'none', pointerEvents: 'none',
                    // Lift the plan off the green field when zoomed out.
                    boxShadow: '0 18px 60px rgba(4,40,24,0.45)',
                  }}
                />
              ) : (
                <div style={{ position: 'absolute', inset: 0, background: 'var(--surface)', border: '1px solid var(--n-200)' }} />
              )}

              <svg
                width={imageW}
                height={imageH}
                viewBox={`0 0 ${imageW} ${imageH}`}
                style={{ position: 'absolute', inset: 0, overflow: 'visible' }}
              >
                {plotItems.items.map(({ plot, coords, phase, dimension, areaBucket }) => {
                  const status = statusById[plot.id] ?? plot.status
                  const matches =
                    (activePhase === 'all' || phase === activePhase) &&
                    (activeStatus === 'all' || status === activeStatus) &&
                    (activeSize === 'all' || dimension === activeSize) &&
                    (activeArea === 'all' || areaBucket === activeArea) &&
                    (!priceFilterActive || (plot.total_price != null && plot.total_price >= priceRange[0] && plot.total_price <= priceRange[1])) &&
                    (activeFacing === 'all' || plot.facing === activeFacing)
                  const hovered = hoveredPlotId === plot.id
                  const fill = STATUS_COLOR[status] ?? STATUS_COLOR.blocked

                  return (
                    <path
                      key={plot.id}
                      data-plot-id={plot.id}
                      d={roundedPolygonPath(coords, PLOT_CORNER_RADIUS)}
                      fill={fill}
                      fillOpacity={matches ? (hovered ? 0.6 : 0.4) : 0.06}
                      stroke={fill}
                      strokeOpacity={matches ? (hovered ? 1 : 0.9) : 0.12}
                      strokeWidth={Math.max((hovered ? 2.4 : 1.6) / transform.scale, 0.8)}
                      strokeLinejoin="round"
                      vectorEffect="non-scaling-stroke"
                      style={{ cursor: 'pointer', transition: 'fill-opacity .16s ease, stroke-opacity .16s ease, stroke-width .16s ease' }}
                    />
                  )
                })}
              </svg>
            </div>
          </div>
        </div>

        <div
          ref={tooltipRef}
          style={{
            position: 'absolute', transform: 'translate(-50%, -100%)', pointerEvents: 'none',
            background: 'var(--ink)', color: 'var(--paper)', padding: '5px 9px', borderRadius: 6,
            fontFamily: 'var(--font-body)', fontSize: 12, whiteSpace: 'nowrap', opacity: 0,
            transition: 'opacity .1s', zIndex: 20, boxShadow: 'var(--shadow-md)',
          }}
        />

        {ready && (
          <FilterBar
            phases={plotItems.phases}
            sizes={plotItems.sizes}
            areas={plotItems.areas}
            facings={plotItems.facings}
            activePhase={activePhase}
            activeStatus={activeStatus}
            activeSize={activeSize}
            activeArea={activeArea}
            activeFacing={activeFacing}
            priceCeil={priceCeil}
            priceStep={priceStep}
            priceRange={priceRange}
            onPhaseChange={setActivePhase}
            onStatusChange={setActiveStatus}
            onSizeChange={setActiveSize}
            onAreaChange={setActiveArea}
            onFacingChange={setActiveFacing}
            onPriceRangeChange={setPriceRange}
            counts={counts}
          />
        )}

        {/* Overlay controls: stop pointerdown so the viewport's setPointerCapture
            can't swallow the click (CLAUDE.md gotcha), and stop dblclick so a
            quick double-tap on "+" doesn't hit the viewport's reset-view. */}
        <div
          onPointerDown={(e) => e.stopPropagation()}
          onDoubleClick={(e) => e.stopPropagation()}
          style={{ position: 'absolute', right: 16, bottom: 16, zIndex: 14, display: 'flex', flexDirection: 'column', gap: 8 }}
        >
          {isMobile && (
            <>
              <button onClick={() => tiltBy(10)} aria-label="Tilt up" style={viewerControlStyle}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><path d="M18 15l-6-6-6 6" /></svg>
              </button>
              <button onClick={() => tiltBy(-10)} aria-label="Tilt down" style={viewerControlStyle}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><path d="M6 9l6 6 6-6" /></svg>
              </button>
            </>
          )}
          <button onClick={() => zoomBy(1.2)} aria-label="Zoom in" style={viewerControlStyle}>+</button>
          <button onClick={() => zoomBy(1 / 1.2)} aria-label="Zoom out" style={viewerControlStyle}>-</button>
          <button onClick={resetView} aria-label="Reset view" style={viewerControlStyle}>
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7" /><path d="M3 3v6h6" /></svg>
          </button>
        </div>

        {showHint && ready && (
          <div
            style={{
              position: 'absolute', left: '50%', bottom: 18, transform: 'translateX(-50%)', zIndex: 15,
              display: 'flex', alignItems: 'center', gap: 8, padding: '7px 14px',
              background: 'rgba(22,19,15,0.82)', color: 'var(--paper)', borderRadius: 999,
              fontFamily: 'var(--font-body)', fontSize: 12, pointerEvents: 'none',
              boxShadow: 'var(--shadow-md)',
            }}
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><path d="M5 9l-3 3 3 3" /><path d="M9 5l3-3 3 3" /><path d="M15 19l-3 3-3-3" /><path d="M19 9l3 3-3 3" /><path d="M2 12h20" /><path d="M12 2v20" /></svg>
            {isMobile
              ? 'Drag to pan · pinch to zoom · twist to rotate · tilt buttons for angle'
              : 'Left-drag to pan - right-drag to tilt/rotate - scroll to zoom'}
          </div>
        )}

        {selectedPlotWithStatus && (
          <PlotPopup
            plot={selectedPlotWithStatus}
            projectName={project.name}
            projectSlug={project.slug}
            onClose={() => setSelectedPlot(null)}
            onBook={() => router.push(`/book?project=${project.slug}`)}
          />
        )}
      </div>
    </div>
  )
}

// ── 4×4 matrix helpers (row-major, length-16 flat arrays) for hit-testing ──
// Replicate the exact CSS transform chain so a screen point can be unprojected
// back to image space. Points are column vectors; result R = M·P.
type Mat = number[]

function matMul(a: Mat, b: Mat): Mat {
  const r = new Array(16).fill(0)
  for (let i = 0; i < 4; i++)
    for (let j = 0; j < 4; j++) {
      let s = 0
      for (let k = 0; k < 4; k++) s += a[i * 4 + k] * b[k * 4 + j]
      r[i * 4 + j] = s
    }
  return r
}

const mTranslate = (x: number, y: number, z: number): Mat =>
  [1, 0, 0, x, 0, 1, 0, y, 0, 0, 1, z, 0, 0, 0, 1]
const mScale = (x: number, y: number, z: number): Mat =>
  [x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0, 0, 0, 0, 1]
const mRotX = (a: number): Mat => {
  const c = Math.cos(a), s = Math.sin(a)
  return [1, 0, 0, 0, 0, c, -s, 0, 0, s, c, 0, 0, 0, 0, 1]
}
const mRotZ = (a: number): Mat => {
  const c = Math.cos(a), s = Math.sin(a)
  return [c, -s, 0, 0, s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]
}
const mPersp = (d: number): Mat =>
  [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, -1 / d, 1]

// Forward transform: image-space (x, y, 0) → viewport-local pixels, matching the
// nested divs: perspective(viewport) · translate(t.x,t.y) · scale(t.scale) ·
// [rotateX(pitch) · rotateZ(bearing) about image centre].
function planMatrix(t: Transform, imageW: number, imageH: number, vw: number, vh: number): Mat {
  const rad = Math.PI / 180
  const cx = imageW / 2, cy = imageH / 2
  const vox = vw / 2, voy = vh / 2 // perspective-origin: 50% 50%
  const persp = matMul(matMul(mTranslate(vox, voy, 0), mPersp(PERSPECTIVE)), mTranslate(-vox, -voy, 0))
  let M = matMul(persp, mTranslate(t.x, t.y, 0))
  M = matMul(M, mScale(t.scale, t.scale, 1))
  M = matMul(M, mTranslate(cx, cy, 0))
  M = matMul(M, mRotX(t.pitch * rad))
  M = matMul(M, mRotZ(t.bearing * rad))
  M = matMul(M, mTranslate(-cx, -cy, 0))
  return M
}

// Even-odd ray-cast point-in-polygon. poly is image-space [[x, y], ...].
function pointInPolygon(px: number, py: number, poly: number[][]): boolean {
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0], yi = poly[i][1]
    const xj = poly[j][0], yj = poly[j][1]
    const intersect = (yi > py) !== (yj > py) &&
      px < ((xj - xi) * (py - yi)) / (yj - yi) + xi
    if (intersect) inside = !inside
  }
  return inside
}

const iconBtnStyle: React.CSSProperties = {
  width: 36, height: 36, display: 'flex', alignItems: 'center', justifyContent: 'center',
  borderRadius: 8, border: '1px solid var(--n-200)', background: 'var(--surface)',
  color: 'var(--ink)', cursor: 'pointer',
}

const ghostBtnStyle: React.CSSProperties = {
  display: 'inline-flex', alignItems: 'center', padding: '9px 16px', borderRadius: 8,
  border: '1px solid var(--n-200)', background: 'var(--surface)', color: 'var(--ink)',
  fontFamily: 'var(--font-body)', fontSize: 13, fontWeight: 500, textDecoration: 'none', whiteSpace: 'nowrap',
}

const primaryBtnStyle: React.CSSProperties = {
  display: 'inline-flex', alignItems: 'center', padding: '9px 18px', borderRadius: 8,
  border: 'none', background: 'var(--forest-deep)', color: '#fff',
  fontFamily: 'var(--font-body)', fontSize: 13, fontWeight: 500, textDecoration: 'none', whiteSpace: 'nowrap',
}

const viewerControlStyle: React.CSSProperties = {
  width: 36, height: 36, display: 'flex', alignItems: 'center', justifyContent: 'center',
  borderRadius: 8, border: '1px solid var(--n-200)', background: 'rgba(246,243,237,0.94)',
  color: 'var(--ink)', cursor: 'pointer', boxShadow: 'var(--shadow-md)',
  fontFamily: 'var(--font-body)', fontSize: 18, fontWeight: 600,
}

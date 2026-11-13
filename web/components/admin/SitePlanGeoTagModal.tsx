'use client'

import { useEffect, useRef, useState } from 'react'
import maplibregl from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import { createBrowserClient } from '@/lib/supabase/client'
import ImageCutoutEditor from './ImageCutoutEditor'

// Combined placement editor: the site plan AND every map decorator live on ONE
// map. Items are GEO-ANCHORED — they stick to the map while panning/zooming
// (their geo bounds are the source of truth; screen rects are re-projected on
// every map move). Click an item to select it; drag/resize/rotate updates its
// geo bounds on release. The toolbar (Edit Image, Delete, rotation) acts on
// the selection. Confirm persists the site plan to projects.geo_bounds and
// each decorator to map_decorators.geo_bounds.

type Corner = 'nw' | 'ne' | 'se' | 'sw'

interface OverlayRect {
  left: number
  top: number
  width: number
  height: number
}

interface Placement {
  rect: OverlayRect
  rotation: number
}

interface EditorItem {
  id: string // 'site-plan' or the decorator uuid
  kind: 'site-plan' | 'decorator'
  label: string
  /** Untouched original — the cutout editor always re-edits from this. */
  originalUrl: string
  /** Transparent-PNG cutout shown when present. */
  cutoutUrl: string | null
  /** Source of truth for position; null until first anchored on the map. */
  geoBounds: number[][] | null
  /** Per-item alignment fade. Transient — the public map always shows 100%. */
  opacity: number
}

const DEFAULT_OPACITY = 0.72

interface Props {
  projectId: string
  sitePlanImageUrl: string | null
  /** Owning company — namespaces uploads for tenant isolation. */
  companyId: string
  /** Current site-plan cutout (if any). Shown while pinning; the pin uses it. */
  mapOverlayImageUrl?: string | null
  projectLat: number | null
  projectLng: number | null
  initialGeoBounds: number[][] | null
  onClose: () => void
  onSaved: (bounds: number[][]) => void
}

const SITE_PLAN_ID = 'site-plan'

function rotatePoint(px: number, py: number, cx: number, cy: number, deg: number) {
  const rad = (deg * Math.PI) / 180
  return {
    x: cx + (px - cx) * Math.cos(rad) - (py - cy) * Math.sin(rad),
    y: cy + (px - cx) * Math.sin(rad) + (py - cy) * Math.cos(rad),
  }
}

/** Geo corners [nw, ne, se, sw] → screen rect + rotation. */
function projectPlacement(map: maplibregl.Map, gb: number[][]): Placement {
  const [nw, ne, , sw] = gb
  const pNW = map.project([nw[0], nw[1]] as [number, number])
  const pNE = map.project([ne[0], ne[1]] as [number, number])
  const pSW = map.project([sw[0], sw[1]] as [number, number])
  const width = Math.hypot(pNE.x - pNW.x, pNE.y - pNW.y)
  const height = Math.hypot(pSW.x - pNW.x, pSW.y - pNW.y)
  const cx = (pNW.x + pNE.x) / 2 + (pSW.x - pNW.x) / 2
  const cy = (pNW.y + pNE.y) / 2 + (pSW.y - pNW.y) / 2
  const rotation = Math.atan2(pNE.y - pNW.y, pNE.x - pNW.x) * (180 / Math.PI)
  return { rect: { left: cx - width / 2, top: cy - height / 2, width, height }, rotation }
}

/** Screen rect + rotation → geo corners [nw, ne, se, sw] at the CURRENT view. */
function unprojectPlacement(map: maplibregl.Map, rect: OverlayRect, rotation: number): number[][] {
  const { left, top, width, height } = rect
  const cx = left + width / 2
  const cy = top + height / 2
  const corner = (px: number, py: number) => {
    const r = rotatePoint(px, py, cx, cy, rotation)
    const ll = map.unproject([r.x, r.y])
    return [ll.lng, ll.lat]
  }
  return [corner(left, top), corner(left + width, top), corner(left + width, top + height), corner(left, top + height)]
}

export default function SitePlanGeoTagModal({
  projectId,
  sitePlanImageUrl,
  companyId,
  mapOverlayImageUrl,
  projectLat,
  projectLng,
  initialGeoBounds,
  onClose,
  onSaved,
}: Props) {
  const mapContainerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<maplibregl.Map | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  const [items, setItems] = useState<EditorItem[]>(() =>
    sitePlanImageUrl
      ? [{
          id: SITE_PLAN_ID,
          kind: 'site-plan',
          label: 'Site Plan',
          originalUrl: sitePlanImageUrl,
          cutoutUrl: mapOverlayImageUrl || null,
          geoBounds: initialGeoBounds && initialGeoBounds.length >= 4 ? initialGeoBounds : null,
          opacity: DEFAULT_OPACITY,
        }]
      : []
  )
  const [selectedId, setSelectedId] = useState(SITE_PLAN_ID)
  // Screen-space projections of every anchored item (recomputed on map move).
  const [placements, setPlacements] = useState<Record<string, Placement>>({})
  // Transient screen-space state of the item being dragged/resized/rotated.
  const [active, setActive] = useState<({ id: string } & Placement) | null>(null)
  const [mapReady, setMapReady] = useState(false)
  const [saving, setSaving] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [editorOpen, setEditorOpen] = useState(false)

  const itemsRef = useRef(items)
  itemsRef.current = items

  const selected = items.find((it) => it.id === selectedId) ?? null

  // Escape closes the modal — but NOT while the cutout editor is open on top of
  // it, or one keypress would discard unsaved placements and brush strokes.
  useEffect(() => {
    if (editorOpen) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, editorOpen])

  // ── Load decorators ────────────────────────────────────────────────────────
  useEffect(() => {
    let cancelled = false
    async function load() {
      const supabase = createBrowserClient()
      const { data } = await supabase
        .from('map_decorators')
        .select('id, name, image_url, cutout_image_url, geo_bounds')
        .eq('project_id', projectId)
        .order('display_order', { ascending: true })
      if (cancelled || !data) return
      setItems((prev) => [
        ...prev.filter((it) => it.kind === 'site-plan'),
        ...data.map((d): EditorItem => ({
          id: d.id,
          kind: 'decorator',
          label: d.name || 'Decorator',
          originalUrl: d.image_url,
          cutoutUrl: d.cutout_image_url,
          geoBounds: Array.isArray(d.geo_bounds) && (d.geo_bounds as number[][]).length >= 4
            ? (d.geo_bounds as number[][])
            : null,
          opacity: DEFAULT_OPACITY,
        })),
      ])
    }
    load()
    return () => { cancelled = true }
  }, [projectId])

  // ── Map init ───────────────────────────────────────────────────────────────
  useEffect(() => {
    if (!mapContainerRef.current) return

    const center: [number, number] = [projectLng ?? 77.5946, projectLat ?? 12.9716]
    const map = new maplibregl.Map({
      container: mapContainerRef.current,
      style: '/api/map/esri-style',
      center,
      zoom: 15,
      dragRotate: true,
      pitchWithRotate: true,
    })
    map.addControl(new maplibregl.NavigationControl({ showCompass: true, visualizePitch: true }), 'top-right')
    mapRef.current = map

    map.on('load', () => {
      if (initialGeoBounds && initialGeoBounds.length >= 4) {
        const bounds = new maplibregl.LngLatBounds()
        initialGeoBounds.slice(0, 4).forEach(([lng, lat]) => bounds.extend([lng, lat] as [number, number]))
        map.fitBounds(bounds, { padding: 140, duration: 0 })
      }
      setMapReady(true)
    })

    return () => {
      map.remove()
      mapRef.current = null
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // ── Keep screen placements glued to the map ────────────────────────────────
  useEffect(() => {
    const map = mapRef.current
    if (!mapReady || !map) return
    const projectAll = () => {
      const out: Record<string, Placement> = {}
      for (const it of itemsRef.current) {
        if (it.geoBounds && it.geoBounds.length >= 4) out[it.id] = projectPlacement(map, it.geoBounds)
      }
      setPlacements(out)
    }
    projectAll()
    map.on('move', projectAll)
    return () => { map.off('move', projectAll) }
  }, [mapReady, items])

  // ── Anchor items that have no geo bounds yet (fresh pin / new decorator) ───
  useEffect(() => {
    const map = mapRef.current
    const container = mapContainerRef.current
    if (!mapReady || !map || !container) return
    if (!items.some((it) => !it.geoBounds)) return
    const W = container.clientWidth
    const H = container.clientHeight
    setItems((prev) =>
      prev.map((it) => {
        if (it.geoBounds) return it
        const size = Math.min(W, H) * (it.kind === 'site-plan' ? 0.48 : 0.26)
        const rect = { left: (W - size) / 2, top: (H - size) / 2, width: size, height: size }
        return { ...it, geoBounds: unprojectPlacement(map, rect, 0) }
      })
    )
  }, [mapReady, items])

  function getPlacement(id: string): Placement | null {
    if (active && active.id === id) return active
    return placements[id] ?? null
  }

  /** Persist a finished screen-space interaction back into geo bounds. */
  function commitPlacement(id: string, placement: Placement) {
    const map = mapRef.current
    setActive(null)
    if (!map) return
    const gb = unprojectPlacement(map, placement.rect, placement.rotation)
    setItems((prev) => prev.map((it) => (it.id === id ? { ...it, geoBounds: gb } : it)))
  }

  // ── Interactions (drag / resize / rotate the SELECTED item) ────────────────
  function onItemMouseDown(e: React.MouseEvent<HTMLDivElement>, id: string) {
    e.preventDefault()
    setSelectedId(id)
    const pl = getPlacement(id)
    if (!pl) return
    mapRef.current?.dragPan.disable()

    const startX = e.clientX
    const startY = e.clientY
    const start = { rect: { ...pl.rect }, rotation: pl.rotation }
    let last = { id, ...start }

    const onMove = (ev: MouseEvent) => {
      last = {
        id,
        rotation: start.rotation,
        rect: {
          ...start.rect,
          left: start.rect.left + (ev.clientX - startX),
          top: start.rect.top + (ev.clientY - startY),
        },
      }
      setActive(last)
    }
    const onUp = () => {
      mapRef.current?.dragPan.enable()
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
      commitPlacement(id, last)
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
  }

  function onHandleMouseDown(e: React.MouseEvent, corner: Corner) {
    e.preventDefault()
    e.stopPropagation()
    const id = selectedId
    const pl = getPlacement(id)
    if (!pl) return
    mapRef.current?.dragPan.disable()

    const MIN = 60
    const startX = e.clientX
    const startY = e.clientY
    const s = { ...pl.rect }
    const rotation = pl.rotation
    const rad = -(rotation * Math.PI) / 180
    let last = { id, rect: { ...s }, rotation }

    const onMove = (ev: MouseEvent) => {
      const dxScreen = ev.clientX - startX
      const dyScreen = ev.clientY - startY
      // transform screen delta into overlay local space (inverse rotation)
      const dx = dxScreen * Math.cos(rad) - dyScreen * Math.sin(rad)
      const dy = dxScreen * Math.sin(rad) + dyScreen * Math.cos(rad)

      let { left, top, width, height } = s

      if (corner === 'nw') {
        const w = Math.max(MIN, s.width - dx)
        const h = Math.max(MIN, s.height - dy)
        left = s.left + (s.width - w)
        top = s.top + (s.height - h)
        width = w; height = h
      } else if (corner === 'ne') {
        const h = Math.max(MIN, s.height - dy)
        top = s.top + (s.height - h)
        width = Math.max(MIN, s.width + dx)
        height = h
      } else if (corner === 'se') {
        width = Math.max(MIN, s.width + dx)
        height = Math.max(MIN, s.height + dy)
      } else {
        const w = Math.max(MIN, s.width - dx)
        left = s.left + (s.width - w)
        width = w
        height = Math.max(MIN, s.height + dy)
      }

      last = { id, rect: { left, top, width, height }, rotation }
      setActive(last)
    }
    const onUp = () => {
      mapRef.current?.dragPan.enable()
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
      commitPlacement(id, last)
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
  }

  function onRotateHandleMouseDown(e: React.MouseEvent) {
    e.preventDefault()
    e.stopPropagation()
    const id = selectedId
    const pl = getPlacement(id)
    const container = mapContainerRef.current
    if (!pl || !container) return
    mapRef.current?.dragPan.disable()

    const rect = container.getBoundingClientRect()
    const cx = rect.left + pl.rect.left + pl.rect.width / 2
    const cy = rect.top + pl.rect.top + pl.rect.height / 2
    const startAngle = Math.atan2(e.clientY - cy, e.clientX - cx) * (180 / Math.PI)
    const startRotation = pl.rotation
    let last = { id, rect: { ...pl.rect }, rotation: startRotation }

    const onMove = (ev: MouseEvent) => {
      const currentAngle = Math.atan2(ev.clientY - cy, ev.clientX - cx) * (180 / Math.PI)
      last = { id, rect: { ...pl.rect }, rotation: startRotation + (currentAngle - startAngle) }
      setActive(last)
    }
    const onUp = () => {
      mapRef.current?.dragPan.enable()
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
      commitPlacement(id, last)
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
  }

  function setRotationForSelected(deg: number) {
    const map = mapRef.current
    const pl = getPlacement(selectedId)
    if (!map || !pl) return
    const gb = unprojectPlacement(map, pl.rect, deg)
    setItems((prev) => prev.map((it) => (it.id === selectedId ? { ...it, geoBounds: gb } : it)))
  }

  // ── Add / delete decorators ────────────────────────────────────────────────
  async function handleAddDecorator(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (fileRef.current) fileRef.current.value = ''
    if (!file) return
    setError(null)
    setUploading(true)
    try {
      const ext = (file.name.split('.').pop() || 'png').toLowerCase()
      const fileId = crypto.randomUUID()
      const path = `${companyId}/${projectId}/decorators/${fileId}.${ext}`

      const res = await fetch('/api/storage/upload-url', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bucket: 'project-media', path, content_type: file.type }),
        credentials: 'include',
      })
      if (!res.ok) throw new Error('Failed to get upload URL')
      const { upload_url, public_url } = await res.json()

      const put = await fetch(upload_url, { method: 'PUT', headers: { 'Content-Type': file.type }, body: file })
      if (!put.ok) throw new Error('Upload to storage failed')

      const supabase = createBrowserClient()
      const { data, error: err } = await supabase
        .from('map_decorators')
        .insert({
          project_id: projectId,
          name: file.name,
          image_url: public_url,
          display_order: items.filter((it) => it.kind === 'decorator').length,
        })
        .select('id, name, image_url, cutout_image_url')
        .single()
      if (err || !data) throw new Error(err?.message || 'Could not save decorator')

      setItems((prev) => [...prev, {
        id: data.id,
        kind: 'decorator',
        label: data.name || 'Decorator',
        originalUrl: data.image_url,
        cutoutUrl: data.cutout_image_url,
        geoBounds: null, // anchored screen-centre by the anchor effect
        opacity: DEFAULT_OPACITY,
      }])
      setSelectedId(data.id)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed')
    } finally {
      setUploading(false)
    }
  }

  async function handleDeleteSelected() {
    if (!selected || selected.kind !== 'decorator') return
    if (!confirm(`Delete decorator "${selected.label}"? This cannot be undone.`)) return
    setDeleting(true)
    setError(null)
    const supabase = createBrowserClient()
    const { error: err } = await supabase.from('map_decorators').delete().eq('id', selected.id)
    setDeleting(false)
    if (err) { setError(err.message); return }
    setItems((prev) => prev.filter((it) => it.id !== selected.id))
    setSelectedId(SITE_PLAN_ID)
  }

  // ── Save everything ────────────────────────────────────────────────────────
  async function handleConfirm() {
    setSaving(true)
    setError(null)
    const sitePlan = items.find((it) => it.kind === 'site-plan')
    if (!sitePlan?.geoBounds) {
      setError('Site plan has no position yet.')
      setSaving(false)
      return
    }
    const supabase = createBrowserClient()
    const { error: e1 } = await supabase
      .from('projects')
      .update({ geo_bounds: sitePlan.geoBounds })
      .eq('id', projectId)
    if (e1) { setError(e1.message); setSaving(false); return }

    for (const it of items) {
      if (it.kind !== 'decorator' || !it.geoBounds) continue
      const { error: e2 } = await supabase
        .from('map_decorators')
        .update({ geo_bounds: it.geoBounds })
        .eq('id', it.id)
      if (e2) { setError(e2.message); setSaving(false); return }
    }
    onSaved(sitePlan.geoBounds)
  }

  const handleStyle: React.CSSProperties = {
    position: 'absolute',
    width: 14,
    height: 14,
    background: '#f59e0b',
    border: '2px solid #fff',
    borderRadius: 2,
    zIndex: 10,
  }

  const selPlacement = getPlacement(selectedId)
  const rotation = selPlacement?.rotation ?? 0
  const displayRotation = ((rotation % 360) + 360) % 360
  const displayRotationSigned = rotation > 180 ? rotation - 360 : rotation < -180 ? rotation + 360 : rotation

  // Site plan below, decorators above (so smaller decorators stay clickable);
  // the selected item always renders on top.
  const ordered = [...items].sort((a, b) => {
    if (a.id === selectedId) return 1
    if (b.id === selectedId) return -1
    if (a.kind !== b.kind) return a.kind === 'site-plan' ? -1 : 1
    return 0
  })

  return (
    <div style={{
      position: 'fixed', inset: 0, zIndex: 50,
      display: 'flex', flexDirection: 'column',
      background: 'rgba(0,0,0,0.88)',
    }}>
      {/* Header — position:relative + zIndex so the toolbar always paints ABOVE the
          map area (which is position:relative and would otherwise composite over it). */}
      <div style={{
        position: 'relative', zIndex: 20,
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        padding: '12px 20px', background: '#111827', color: '#fff', flexShrink: 0,
        gap: 12, flexWrap: 'wrap',
      }}>
        <div style={{ flexShrink: 0 }}>
          <p style={{ fontSize: 14, fontWeight: 600, margin: 0 }}>Pin to Map</p>
          <p style={{ fontSize: 12, color: '#9ca3af', margin: '3px 0 0' }}>
            Click an image to select · Drag to move · Corner handles resize · Rotation handle rotates · Images stay pinned while the map moves
          </p>
        </div>

        {/* Selection indicator */}
        <div style={{
          display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0,
          padding: '5px 12px', borderRadius: 999, background: '#1f2937',
        }}>
          <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#f59e0b', flexShrink: 0 }} />
          <span style={{ fontSize: 12, color: '#e5e7eb', maxWidth: 180, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {selected ? selected.label : 'Nothing selected'}
          </span>
        </div>

        {/* Rotation control (selected item) */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 1, maxWidth: 300 }}>
          <span style={{ fontSize: 12, color: '#9ca3af', flexShrink: 0 }}>Rotation</span>
          <input
            type="range"
            min={-180}
            max={180}
            step={0.5}
            value={displayRotationSigned}
            onChange={(e) => setRotationForSelected(parseFloat(e.target.value))}
            disabled={!selPlacement}
            style={{ flex: 1, accentColor: '#f59e0b', cursor: 'pointer' }}
          />
          <span style={{
            fontSize: 12, color: '#f59e0b', fontFamily: 'monospace',
            minWidth: 44, textAlign: 'right', flexShrink: 0,
          }}>
            {Math.round(displayRotation)}°
          </span>
          <button
            type="button"
            onClick={() => setRotationForSelected(0)}
            disabled={!selPlacement}
            style={{
              padding: '3px 8px', border: '1px solid #374151', borderRadius: 3,
              background: 'none', color: '#9ca3af', fontSize: 11, cursor: 'pointer',
              flexShrink: 0,
            }}
          >
            Reset
          </button>
        </div>

        {/* Opacity control — SELECTED item only; alignment aid (public map shows 100%) */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 1, maxWidth: 220 }}>
          <span style={{ fontSize: 12, color: '#9ca3af', flexShrink: 0 }}>Opacity</span>
          <input
            type="range"
            min={0.1}
            max={1}
            step={0.05}
            value={selected?.opacity ?? DEFAULT_OPACITY}
            disabled={!selected}
            onChange={(e) => {
              const v = parseFloat(e.target.value)
              setItems((prev) => prev.map((it) => (it.id === selectedId ? { ...it, opacity: v } : it)))
            }}
            style={{ flex: 1, accentColor: '#f59e0b', cursor: 'pointer' }}
            title="Fade the selected image to align it — the live map always shows it at 100%"
          />
          <span style={{
            fontSize: 12, color: '#f59e0b', fontFamily: 'monospace',
            minWidth: 40, textAlign: 'right', flexShrink: 0,
          }}>
            {Math.round((selected?.opacity ?? DEFAULT_OPACITY) * 100)}%
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexShrink: 0 }}>
          {error && <span style={{ fontSize: 12, color: '#f87171', maxWidth: 260 }}>{error}</span>}
          <button
            type="button"
            onClick={() => !uploading && fileRef.current?.click()}
            disabled={uploading || saving}
            title="Overlay an extra image (garden, trees, landscaping) on the map. Renders beneath the site plan on the public map."
            style={{
              padding: '7px 14px', border: '1px solid #4b5563', borderRadius: 4,
              background: 'none', color: '#d1d5db', fontSize: 13, fontWeight: 500,
              cursor: uploading ? 'not-allowed' : 'pointer',
            }}
          >
            {uploading ? 'Uploading…' : '+ Add Decorator'}
          </button>
          <input ref={fileRef} type="file" accept="image/*" onChange={handleAddDecorator} style={{ display: 'none' }} />
          {selected?.kind === 'decorator' && (
            <button
              type="button"
              onClick={handleDeleteSelected}
              disabled={deleting || saving}
              style={{
                padding: '7px 14px', border: '1px solid #7f1d1d', borderRadius: 4,
                background: 'none', color: '#fca5a5', fontSize: 13, cursor: 'pointer',
              }}
            >
              {deleting ? 'Deleting…' : '🗑 Delete'}
            </button>
          )}
          <button
            type="button"
            onClick={() => selected && setEditorOpen(true)}
            disabled={saving || !selected}
            title="Crop or cut out the selected image so only it shows on the map"
            style={{
              padding: '7px 14px', border: '1px solid #f59e0b', borderRadius: 4,
              background: 'none', color: '#fbbf24', fontSize: 13, fontWeight: 500,
              cursor: selected ? 'pointer' : 'not-allowed',
            }}
          >
            ✂️ Edit Image
          </button>
          <button
            onClick={onClose}
            disabled={saving}
            style={{
              padding: '7px 16px', border: '1px solid #374151', borderRadius: 4,
              background: 'none', color: '#d1d5db', fontSize: 13, cursor: 'pointer',
            }}
          >
            Cancel
          </button>
          <button
            onClick={handleConfirm}
            disabled={saving}
            style={{
              padding: '7px 16px', border: 'none', borderRadius: 4,
              background: '#22c55e', color: '#fff', fontSize: 13, fontWeight: 600,
              cursor: saving ? 'not-allowed' : 'pointer', opacity: saving ? 0.6 : 1,
            }}
          >
            {saving ? 'Saving…' : 'Confirm Placement'}
          </button>
        </div>
      </div>

      {/* Map + overlays */}
      <div style={{ position: 'relative', flex: 1 }}>
        <div ref={mapContainerRef} style={{ position: 'absolute', inset: 0 }} />

        {mapReady && ordered.map((it) => {
          const pl = getPlacement(it.id)
          if (!pl) return null
          const isSelected = it.id === selectedId
          return (
            <div
              key={it.id}
              onMouseDown={(e) => onItemMouseDown(e, it.id)}
              title={it.label}
              style={{
                position: 'absolute',
                left: pl.rect.left,
                top: pl.rect.top,
                width: pl.rect.width,
                height: pl.rect.height,
                transform: `rotate(${pl.rotation}deg)`,
                transformOrigin: 'center center',
                cursor: 'move',
                border: isSelected ? '2px solid #f59e0b' : '1px dashed rgba(245, 158, 11, 0.45)',
                boxSizing: 'border-box',
                userSelect: 'none',
                zIndex: isSelected ? 3 : it.kind === 'decorator' ? 2 : 1,
              }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={it.cutoutUrl || it.originalUrl}
                alt={it.label}
                draggable={false}
                style={{
                  width: '100%', height: '100%', objectFit: 'fill',
                  opacity: it.opacity, display: 'block', pointerEvents: 'none',
                  userSelect: 'none',
                }}
              />

              {isSelected && (
                <>
                  {/* Rotation handle — top center */}
                  <div
                    onMouseDown={onRotateHandleMouseDown}
                    title="Drag to rotate"
                    style={{
                      position: 'absolute',
                      top: -36,
                      left: '50%',
                      transform: 'translateX(-50%)',
                      width: 20,
                      height: 20,
                      background: '#f59e0b',
                      border: '2px solid #fff',
                      borderRadius: '50%',
                      cursor: 'grab',
                      zIndex: 10,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    {/* stem line */}
                    <div style={{
                      position: 'absolute',
                      bottom: -16,
                      left: '50%',
                      transform: 'translateX(-50%)',
                      width: 2,
                      height: 14,
                      background: '#f59e0b',
                    }} />
                    {/* rotation icon */}
                    <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="#111" strokeWidth="2.5" strokeLinecap="round">
                      <path d="M21 12a9 9 0 1 1-9-9" />
                      <polyline points="21 3 21 9 15 9" />
                    </svg>
                  </div>

                  {/* NW handle */}
                  <div onMouseDown={(e) => onHandleMouseDown(e, 'nw')}
                    style={{ ...handleStyle, top: -7, left: -7, cursor: 'nwse-resize' }} />
                  {/* NE handle */}
                  <div onMouseDown={(e) => onHandleMouseDown(e, 'ne')}
                    style={{ ...handleStyle, top: -7, right: -7, cursor: 'nesw-resize' }} />
                  {/* SE handle */}
                  <div onMouseDown={(e) => onHandleMouseDown(e, 'se')}
                    style={{ ...handleStyle, bottom: -7, right: -7, cursor: 'nwse-resize' }} />
                  {/* SW handle */}
                  <div onMouseDown={(e) => onHandleMouseDown(e, 'sw')}
                    style={{ ...handleStyle, bottom: -7, left: -7, cursor: 'nesw-resize' }} />
                </>
              )}
            </div>
          )
        })}
      </div>

      {editorOpen && selected && (
        <ImageCutoutEditor
          imageUrl={selected.originalUrl}
          companyId={companyId}
          projectId={projectId}
          title={selected.kind === 'site-plan' ? 'Cut Out Map Overlay' : 'Cut Out Decorator'}
          uploadPath={selected.kind === 'decorator'
            ? `${companyId}/${projectId}/decorators/${selected.id}-cutout.png`
            : undefined}
          bucket={selected.kind === 'decorator' ? 'project-media' : undefined}
          onPersist={selected.kind === 'decorator'
            ? async (url) => {
                const supabase = createBrowserClient()
                const { error: err } = await supabase
                  .from('map_decorators')
                  .update({ cutout_image_url: url })
                  .eq('id', selected.id)
                return err ? err.message : null
              }
            : undefined}
          onClose={() => setEditorOpen(false)}
          onSaved={(url) => {
            setItems((prev) => prev.map((it) => (it.id === selectedId ? { ...it, cutoutUrl: url } : it)))
            setEditorOpen(false)
          }}
        />
      )}
    </div>
  )
}

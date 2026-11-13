'use client'

import 'leaflet/dist/leaflet.css'
import L from 'leaflet'
import { useEffect, useRef, useState, useCallback } from 'react'
import { createBrowserClient } from '@/lib/supabase/client'
import { V1_SCHEMA } from '@/lib/supabase/schema'
import { toLeafletCoords, fromLeafletCoords, type PixelCoord } from '@/lib/leaflet-coords'
import type { Database } from '@/types/database'

type PlotStatus = Database['public']['Enums']['plot_status']

export interface PlotRecord {
  id: string
  plot_identifier: string
  polygon_coordinates: number[][] | null
  status: PlotStatus
}

interface PolygonEditorProps {
  projectId: string
  sitePlanImageUrl: string
  sitePlanWidth: number
  sitePlanHeight: number
  initialPlots: PlotRecord[]
  /** Optional plot to focus on load: unmapped → start drawing for it, mapped → open for edit. */
  focusPlotId?: string | null
}

type Mode = 'VIEW' | 'DRAW' | 'CLOSING' | 'EDIT' | 'MULTISELECT' | 'MULTISELECT_MOVE'

const STATUS_COLORS: Record<PlotStatus, string> = {
  available: '#22c55e',
  booked: '#ef4444',
  sold: '#7f1d1d',
  blocked: '#9ca3af',
  negotiation: '#f59e0b',
}

function polygonStyle(status: PlotStatus, highlighted = false): L.PathOptions {
  return {
    color: highlighted ? '#1d4ed8' : STATUS_COLORS[status],
    weight: highlighted ? 2.5 : 2,
    opacity: 1,
    fillColor: highlighted ? '#3b82f6' : STATUS_COLORS[status],
    fillOpacity: highlighted ? 0.45 : 0.3,
  }
}

const IDENTIFIER_RE = /^[a-zA-Z0-9-]+$/

export default function PolygonEditor({
  projectId,
  sitePlanImageUrl,
  sitePlanWidth,
  sitePlanHeight,
  initialPlots,
  focusPlotId,
}: PolygonEditorProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<L.Map | null>(null)
  const polygonLayerRef = useRef<Map<string, L.Polygon>>(new Map())
  const drawGroupRef = useRef<L.LayerGroup | null>(null)
  const editGroupRef = useRef<L.LayerGroup | null>(null)
  const editCoordsRef = useRef<[number, number][]>([])
  const plotsRef = useRef<PlotRecord[]>(initialPlots)
  const prevSelectedIdRef = useRef<string | null>(null)
  const didFocusRef = useRef(false)
  const selectedHandleIdxRef = useRef<number | null>(null)
  // stable refs for use inside event-handler closures
  const modeRef = useRef<Mode>('VIEW')
  const selectedPlotIdsRef = useRef<Set<string>>(new Set())
  // multi-move working coords (mutated in-place during drag)
  const multiEditCoordsRef = useRef<Map<string, [number, number][]>>(new Map())

  const [plots, setPlots] = useState<PlotRecord[]>(initialPlots)
  const [mode, setMode] = useState<Mode>('VIEW')
  // When set, DRAW/CLOSING is mapping a polygon onto this EXISTING plot (update),
  // instead of creating a brand-new plot (insert).
  const [drawTargetPlotId, setDrawTargetPlotId] = useState<string | null>(null)
  const [drawVertices, setDrawVertices] = useState<[number, number][]>([])
  const [selectedPlotId, setSelectedPlotId] = useState<string | null>(null)
  const [selectedPlotIds, setSelectedPlotIds] = useState<Set<string>>(new Set())
  const [pendingIdentifier, setPendingIdentifier] = useState('')
  const [editIdentifier, setEditIdentifier] = useState('')
  const [identifierError, setIdentifierError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [bulkSaving, setBulkSaving] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [confirmRemovePolygon, setConfirmRemovePolygon] = useState(false)
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false)
  const [toast, setToast] = useState<{ msg: string; type: 'ok' | 'err' } | null>(null)
  const [selectedHandleIdx, setSelectedHandleIdx] = useState<number | null>(null)
  const [movePolygonMode, setMovePolygonMode] = useState(false)
  const [editVersion, setEditVersion] = useState(0)

  useEffect(() => { plotsRef.current = plots }, [plots])
  useEffect(() => { modeRef.current = mode }, [mode])
  useEffect(() => { selectedPlotIdsRef.current = selectedPlotIds }, [selectedPlotIds])

  const showToast = useCallback((msg: string, type: 'ok' | 'err') => {
    setToast({ msg, type })
    const id = setTimeout(() => setToast(null), 3500)
    return () => clearTimeout(id)
  }, [])

  function validateIdentifier(val: string, excludeId?: string): string | null {
    const v = val.trim()
    if (!v) return 'Identifier is required'
    if (!IDENTIFIER_RE.test(v)) return 'Only alphanumeric characters and hyphens'
    const dup = plotsRef.current.find((p) => p.plot_identifier === v && p.id !== excludeId)
    if (dup) return 'Identifier already used in this project'
    return null
  }

  // ─── Map init ────────────────────────────────────────────────────────────────
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return

    const bounds: L.LatLngBoundsExpression = [[0, 0], [sitePlanHeight, sitePlanWidth]]
    const map = L.map(containerRef.current, {
      crs: L.CRS.Simple,
      minZoom: -3,
      maxZoom: 3,
      zoomSnap: 0.25,
      attributionControl: false,
      zoomControl: true,
    })

    L.imageOverlay(sitePlanImageUrl, bounds).addTo(map)
    map.fitBounds(bounds, { padding: [20, 20] })

    drawGroupRef.current = L.layerGroup().addTo(map)
    editGroupRef.current = L.layerGroup().addTo(map)

    plotsRef.current.forEach((plot) => {
      if (!plot.polygon_coordinates?.length) return
      addPolygonToMap(map, plot)
    })

    mapRef.current = map

    return () => {
      mapRef.current?.remove()
      mapRef.current = null
      polygonLayerRef.current.clear()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // ─── Deep-link focus: /mapping?plot=<id> ──────────────────────────────────────
  useEffect(() => {
    if (didFocusRef.current || !focusPlotId || !mapRef.current) return
    const plot = plotsRef.current.find((p) => p.id === focusPlotId)
    if (!plot) return
    didFocusRef.current = true
    if (!plot.polygon_coordinates?.length) {
      startDrawForPlot(plot.id)
    } else {
      setSelectedPlotId(plot.id)
      setMode('EDIT')
      const poly = polygonLayerRef.current.get(plot.id)
      if (poly) mapRef.current.fitBounds(poly.getBounds(), { maxZoom: 2 })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusPlotId])

  // ─── Register polygon on map + click handler ──────────────────────────────────
  function addPolygonToMap(map: L.Map, plot: PlotRecord) {
    if (!plot.polygon_coordinates?.length) return
    const coords = toLeafletCoords(plot.polygon_coordinates as PixelCoord[])
    const polygon = L.polygon(coords, polygonStyle(plot.status))
      .addTo(map)
      .bindTooltip(plot.plot_identifier, {
        permanent: true,
        direction: 'center',
        className: 'plot-label',
      })

    polygon.on('click', (e: L.LeafletEvent) => {
      L.DomEvent.stopPropagation(e as L.LeafletMouseEvent)
      const currentMode = modeRef.current
      if (currentMode === 'MULTISELECT') {
        setSelectedPlotIds((prev) => {
          const next = new Set(prev)
          next.has(plot.id) ? next.delete(plot.id) : next.add(plot.id)
          return next
        })
      } else if (currentMode === 'VIEW') {
        setSelectedPlotId(plot.id)
        setMode('EDIT')
      }
    })

    polygonLayerRef.current.set(plot.id, polygon)
    return polygon
  }

  // ─── Cursor for DRAW mode ─────────────────────────────────────────────────────
  useEffect(() => {
    if (!containerRef.current) return
    containerRef.current.style.cursor = mode === 'DRAW' ? 'crosshair' : ''
  }, [mode])

  // ─── Keyboard shortcuts ───────────────────────────────────────────────────────
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        if (mode === 'DRAW' || mode === 'CLOSING') cancelDraw()
        else if (mode === 'EDIT') exitEdit()
        else if (mode === 'MULTISELECT') exitMultiSelect()
        else if (mode === 'MULTISELECT_MOVE') cancelMultiMove()
      }
      if (e.key === 'z' && (e.ctrlKey || e.metaKey) && mode === 'DRAW') {
        e.preventDefault()
        setDrawVertices((prev) => prev.slice(0, -1))
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode])

  // ─── Map click (DRAW mode) ────────────────────────────────────────────────────
  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    function onMapClick(e: L.LeafletMouseEvent) {
      if (mode !== 'DRAW') return
      setDrawVertices((prev) => [...prev, fromLeafletCoords([e.latlng])[0] as [number, number]])
    }
    map.on('click', onMapClick)
    return () => { map.off('click', onMapClick) }
  }, [mode])

  // ─── Draw preview ─────────────────────────────────────────────────────────────
  useEffect(() => {
    const group = drawGroupRef.current
    if (!group) return
    group.clearLayers()
    if (drawVertices.length === 0) return

    drawVertices.forEach(([x, y]) => {
      L.circleMarker([y, x], { radius: 5, color: '#1d4ed8', fillColor: '#3b82f6', fillOpacity: 1, weight: 2 }).addTo(group)
    })

    const latLngs = drawVertices.map(([x, y]) => L.latLng(y, x))
    L.polyline(latLngs, { color: '#1d4ed8', weight: 2, dashArray: '6 4' }).addTo(group)

    if (drawVertices.length >= 2) {
      const [fx, fy] = drawVertices[0]
      const [lx, ly] = drawVertices[drawVertices.length - 1]
      L.polyline([[ly, lx], [fy, fx]], { color: '#1d4ed8', weight: 1.5, dashArray: '3 5', opacity: 0.5 }).addTo(group)
    }

    if (mode === 'CLOSING' && drawVertices.length >= 3) {
      group.clearLayers()
      L.polygon(latLngs, { color: '#1d4ed8', fillColor: '#3b82f6', fillOpacity: 0.3, weight: 2 }).addTo(group)
    }
  }, [drawVertices, mode])

  // ─── EDIT mode: vertex handles + single-plot move ─────────────────────────────
  useEffect(() => {
    const group = editGroupRef.current
    if (!group) return
    group.clearLayers()

    if (mode !== 'EDIT' || !selectedPlotId) return

    const plot = plotsRef.current.find((p) => p.id === selectedPlotId)
    if (!plot?.polygon_coordinates?.length) return
    const currentMap = mapRef.current!

    if (prevSelectedIdRef.current !== selectedPlotId) {
      prevSelectedIdRef.current = selectedPlotId
      editCoordsRef.current = (plot.polygon_coordinates as number[][]).map(([x, y]) => [x, y] as [number, number])
    }

    const plotId = selectedPlotId

    if (!movePolygonMode) {
      const dragState = { idx: -1, moved: false }
      const handles: L.CircleMarker[] = []

      editCoordsRef.current.forEach(([x, y], idx) => {
        const isSelected = selectedHandleIdx === idx
        const handle = L.circleMarker(toLeafletCoords([[x, y]])[0] as L.LatLngExpression, {
          radius: isSelected ? 8 : 6,
          color: isSelected ? '#dc2626' : '#1d4ed8',
          fillColor: isSelected ? '#ef4444' : '#3b82f6',
          fillOpacity: 1,
          weight: 2,
          bubblingMouseEvents: false,
        })

        handle.on('mousedown', (e: L.LeafletMouseEvent) => {
          L.DomEvent.stopPropagation(e)
          dragState.idx = idx
          dragState.moved = false
          currentMap.dragging.disable()
        })

        handle.addTo(group)
        handles.push(handle)
      })

      function onMouseMove(e: L.LeafletMouseEvent) {
        if (dragState.idx === -1) return
        dragState.moved = true
        handles[dragState.idx].setLatLng(e.latlng)
        editCoordsRef.current[dragState.idx] = fromLeafletCoords([e.latlng])[0] as [number, number]
        const polygon = polygonLayerRef.current.get(plotId)
        if (polygon) polygon.setLatLngs(editCoordsRef.current.map(([cx, cy]) => L.latLng(cy, cx)))
      }

      function onMouseUp() {
        if (dragState.idx === -1) return
        if (!dragState.moved) {
          const clickedIdx = dragState.idx
          const next = selectedHandleIdxRef.current === clickedIdx ? null : clickedIdx
          setSelectedHandleIdx(next)
          selectedHandleIdxRef.current = next
        }
        dragState.idx = -1
        currentMap.dragging.enable()
      }

      function onMapClick() {
        if (selectedHandleIdxRef.current !== null) {
          setSelectedHandleIdx(null)
          selectedHandleIdxRef.current = null
        }
      }

      currentMap.on('mousemove', onMouseMove)
      currentMap.on('mouseup', onMouseUp)
      currentMap.on('click', onMapClick)

      return () => {
        currentMap.off('mousemove', onMouseMove)
        currentMap.off('mouseup', onMouseUp)
        currentMap.off('click', onMapClick)
        currentMap.dragging.enable()
      }
    } else {
      const polygonMaybe = polygonLayerRef.current.get(plotId)
      if (!polygonMaybe) return
      const polygon = polygonMaybe
      const moveState = { active: false, lastLatLng: null as L.LatLng | null }

      const overlay = L.polygon(
        editCoordsRef.current.map(([x, y]) => L.latLng(y, x)),
        { color: '#1d4ed8', weight: 3, fillOpacity: 0.05, bubblingMouseEvents: false, interactive: true }
      ).addTo(group)

      requestAnimationFrame(() => {
        const el = overlay.getElement() as SVGElement | null
        if (el) el.style.cursor = 'grab'
      })

      overlay.on('mousedown', (e: L.LeafletMouseEvent) => {
        L.DomEvent.stopPropagation(e)
        moveState.active = true
        moveState.lastLatLng = e.latlng
        currentMap.dragging.disable()
        const el = overlay.getElement() as SVGElement | null
        if (el) el.style.cursor = 'grabbing'
      })

      function onMouseMove(e: L.LeafletMouseEvent) {
        if (!moveState.active || !moveState.lastLatLng) return
        const dLat = e.latlng.lat - moveState.lastLatLng.lat
        const dLng = e.latlng.lng - moveState.lastLatLng.lng
        moveState.lastLatLng = e.latlng
        editCoordsRef.current = editCoordsRef.current.map(([x, y]) => [x + dLng, y + dLat] as [number, number])
        const newLatLngs = editCoordsRef.current.map(([cx, cy]) => L.latLng(cy, cx))
        polygon.setLatLngs(newLatLngs)
        overlay.setLatLngs(newLatLngs)
      }

      function onMouseUp() {
        if (!moveState.active) return
        moveState.active = false
        moveState.lastLatLng = null
        currentMap.dragging.enable()
        const el = overlay.getElement() as SVGElement | null
        if (el) el.style.cursor = 'grab'
      }

      currentMap.on('mousemove', onMouseMove)
      currentMap.on('mouseup', onMouseUp)

      return () => {
        currentMap.off('mousemove', onMouseMove)
        currentMap.off('mouseup', onMouseUp)
        currentMap.dragging.enable()
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, selectedPlotId, editVersion, movePolygonMode, selectedHandleIdx])

  // ─── MULTISELECT_MOVE: drag all selected polygons together ────────────────────
  useEffect(() => {
    if (mode !== 'MULTISELECT_MOVE') return
    const mapCandidate = mapRef.current
    if (!mapCandidate || selectedPlotIdsRef.current.size === 0) return
    const map: L.Map = mapCandidate

    const group = L.layerGroup().addTo(map)
    const overlayMap = new Map<string, L.Polygon>()
    const moveState = { active: false, lastLatLng: null as L.LatLng | null }

    // Snapshot coords from current plots state
    multiEditCoordsRef.current = new Map()
    selectedPlotIdsRef.current.forEach((plotId) => {
      const plot = plotsRef.current.find((p) => p.id === plotId)
      if (plot?.polygon_coordinates?.length) {
        multiEditCoordsRef.current.set(
          plotId,
          (plot.polygon_coordinates as number[][]).map(([x, y]) => [x, y] as [number, number])
        )
      }
    })

    // Build per-plot drag overlays
    multiEditCoordsRef.current.forEach((coords, plotId) => {
      const overlay = L.polygon(
        coords.map(([x, y]) => L.latLng(y, x)),
        { color: '#1d4ed8', weight: 2.5, fillOpacity: 0.08, bubblingMouseEvents: false, interactive: true }
      ).addTo(group)

      requestAnimationFrame(() => {
        const el = overlay.getElement() as SVGElement | null
        if (el) el.style.cursor = 'grab'
      })

      overlay.on('mousedown', (e: L.LeafletMouseEvent) => {
        L.DomEvent.stopPropagation(e)
        moveState.active = true
        moveState.lastLatLng = e.latlng
        map.dragging.disable()
        overlayMap.forEach((ov) => {
          const el = ov.getElement() as SVGElement | null
          if (el) el.style.cursor = 'grabbing'
        })
      })

      overlayMap.set(plotId, overlay)
    })

    function onMouseMove(e: L.LeafletMouseEvent) {
      if (!moveState.active || !moveState.lastLatLng) return
      const dLat = e.latlng.lat - moveState.lastLatLng.lat
      const dLng = e.latlng.lng - moveState.lastLatLng.lng
      moveState.lastLatLng = e.latlng

      multiEditCoordsRef.current.forEach((coords, plotId) => {
        const newCoords: [number, number][] = coords.map(([x, y]) => [x + dLng, y + dLat])
        multiEditCoordsRef.current.set(plotId, newCoords)
        polygonLayerRef.current.get(plotId)?.setLatLngs(newCoords.map(([cx, cy]) => L.latLng(cy, cx)))
        overlayMap.get(plotId)?.setLatLngs(newCoords.map(([cx, cy]) => L.latLng(cy, cx)))
      })
    }

    function onMouseUp() {
      if (!moveState.active) return
      moveState.active = false
      moveState.lastLatLng = null
      map.dragging.enable()
      overlayMap.forEach((ov) => {
        const el = ov.getElement() as SVGElement | null
        if (el) el.style.cursor = 'grab'
      })
    }

    map.on('mousemove', onMouseMove)
    map.on('mouseup', onMouseUp)

    return () => {
      map.off('mousemove', onMouseMove)
      map.off('mouseup', onMouseUp)
      map.dragging.enable()
      group.remove()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode])

  // ─── Highlight selected polygons ──────────────────────────────────────────────
  useEffect(() => {
    polygonLayerRef.current.forEach((polygon, plotId) => {
      const plot = plotsRef.current.find((p) => p.id === plotId)
      if (!plot) return
      const isHighlighted = plotId === selectedPlotId || selectedPlotIds.has(plotId)
      polygon.setStyle(polygonStyle(plot.status, isHighlighted))
    })
  }, [selectedPlotId, selectedPlotIds])

  // ─── Reset edit state on selection change ─────────────────────────────────────
  useEffect(() => {
    const plot = plotsRef.current.find((p) => p.id === selectedPlotId)
    if (plot) setEditIdentifier(plot.plot_identifier)
    setIdentifierError(null)
    setConfirmDelete(false)
    setConfirmRemovePolygon(false)
    setSelectedHandleIdx(null)
    selectedHandleIdxRef.current = null
    setMovePolygonMode(false)
  }, [selectedPlotId])

  // ─── Realtime sync ────────────────────────────────────────────────────────────
  useEffect(() => {
    const supabase = createBrowserClient()
    const channel = supabase
      .channel(`polygon-editor-${projectId}`)
      .on('postgres_changes', { event: '*', schema: V1_SCHEMA, table: 'plots', filter: `project_id=eq.${projectId}` }, (payload) => {
        const currentMap = mapRef.current
        if (!currentMap) return

        if (payload.eventType === 'DELETE') {
          const deletedId = (payload.old as { id: string }).id
          const poly = polygonLayerRef.current.get(deletedId)
          if (poly) { poly.remove(); polygonLayerRef.current.delete(deletedId) }
          setPlots((prev) => prev.filter((p) => p.id !== deletedId))

        } else if (payload.eventType === 'INSERT') {
          const incoming = payload.new as PlotRecord
          if (!incoming.polygon_coordinates?.length) return
          setPlots((prev) => {
            if (prev.some((p) => p.id === incoming.id)) return prev
            return [...prev, incoming]
          })
          if (!polygonLayerRef.current.has(incoming.id)) {
            const poly = addPolygonToMap(currentMap, incoming)
            if (poly) poly.setStyle(polygonStyle(incoming.status))
          }

        } else if (payload.eventType === 'UPDATE') {
          const updated = payload.new as PlotRecord
          setPlots((prev) => prev.map((p) => p.id === updated.id ? updated : p))
          const poly = polygonLayerRef.current.get(updated.id)
          if (poly) {
            if (updated.polygon_coordinates?.length) {
              poly.setLatLngs(toLeafletCoords(updated.polygon_coordinates as PixelCoord[]))
              poly.setStyle(polygonStyle(updated.status))
              if (updated.plot_identifier) poly.setTooltipContent(updated.plot_identifier)
            } else {
              // Polygon was cleared elsewhere — drop it from the map.
              poly.remove()
              polygonLayerRef.current.delete(updated.id)
            }
          } else if (updated.polygon_coordinates?.length) {
            // Newly mapped in another session — render it now.
            const poly2 = addPolygonToMap(currentMap, updated)
            if (poly2) poly2.setStyle(polygonStyle(updated.status))
          }
        }
      })
      .subscribe()

    return () => { supabase.removeChannel(channel) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId])

  // ─── Actions ──────────────────────────────────────────────────────────────────

  function enterDrawMode() {
    if (mode === 'MULTISELECT' || mode === 'MULTISELECT_MOVE') exitMultiSelect()
    setSelectedPlotId(null)
    editGroupRef.current?.clearLayers()
    setDrawTargetPlotId(null)
    setDrawVertices([])
    setPendingIdentifier('')
    setIdentifierError(null)
    setMode('DRAW')
  }

  // Draw a polygon for an EXISTING plot that has none yet (updates it, no new row).
  function startDrawForPlot(plotId: string) {
    if (mode === 'MULTISELECT' || mode === 'MULTISELECT_MOVE') exitMultiSelect()
    if (mode === 'EDIT') exitEdit()
    setSelectedPlotId(null)
    editGroupRef.current?.clearLayers()
    setDrawTargetPlotId(plotId)
    setDrawVertices([])
    setPendingIdentifier('')
    setIdentifierError(null)
    setMode('DRAW')
  }

  function cancelDraw() {
    drawGroupRef.current?.clearLayers()
    setDrawTargetPlotId(null)
    setDrawVertices([])
    setPendingIdentifier('')
    setIdentifierError(null)
    setMode('VIEW')
  }

  function closePolygon() {
    if (drawVertices.length < 3) return
    setMode('CLOSING')
  }

  function exitEdit() {
    editGroupRef.current?.clearLayers()
    const prevId = selectedPlotId
    setSelectedPlotId(null)
    setConfirmDelete(false)
    setConfirmRemovePolygon(false)
    setSelectedHandleIdx(null)
    selectedHandleIdxRef.current = null
    setMovePolygonMode(false)
    prevSelectedIdRef.current = null
    setMode('VIEW')
    if (prevId) {
      const plot = plotsRef.current.find((p) => p.id === prevId)
      const poly = polygonLayerRef.current.get(prevId)
      if (plot && poly) poly.setStyle(polygonStyle(plot.status))
    }
  }

  function enterMultiSelect() {
    if (mode === 'EDIT') exitEdit()
    setSelectedPlotId(null)
    setSelectedPlotIds(new Set())
    setConfirmBulkDelete(false)
    setMode('MULTISELECT')
  }

  function exitMultiSelect() {
    // Restore any visually highlighted polygons
    selectedPlotIdsRef.current.forEach((plotId) => {
      const plot = plotsRef.current.find((p) => p.id === plotId)
      const poly = polygonLayerRef.current.get(plotId)
      if (plot && poly) poly.setStyle(polygonStyle(plot.status, false))
    })
    setSelectedPlotIds(new Set())
    setConfirmBulkDelete(false)
    setMode('VIEW')
  }

  function cancelMultiMove() {
    // Restore polygon positions from plots state (undo in-progress drag)
    selectedPlotIds.forEach((plotId) => {
      const plot = plotsRef.current.find((p) => p.id === plotId)
      const poly = polygonLayerRef.current.get(plotId)
      if (plot?.polygon_coordinates?.length && poly) {
        poly.setLatLngs(toLeafletCoords(plot.polygon_coordinates as PixelCoord[]))
      }
    })
    setMode('MULTISELECT')
  }

  function deleteSelectedHandle() {
    const idx = selectedHandleIdx
    if (idx === null || editCoordsRef.current.length <= 3) return
    editCoordsRef.current = editCoordsRef.current.filter((_, i) => i !== idx)
    const polygon = polygonLayerRef.current.get(selectedPlotId!)
    if (polygon) polygon.setLatLngs(editCoordsRef.current.map(([x, y]) => L.latLng(y, x)))
    setSelectedHandleIdx(null)
    selectedHandleIdxRef.current = null
    setEditVersion((v) => v + 1)
  }

  async function handleSaveDraw() {
    const err = validateIdentifier(pendingIdentifier)
    if (err) { setIdentifierError(err); return }

    setSaving(true)
    const supabase = createBrowserClient()
    const { data, error } = await supabase
      .from('plots')
      .insert({
        project_id: projectId,
        plot_identifier: pendingIdentifier.trim(),
        polygon_coordinates: drawVertices as unknown as Database['public']['Tables']['plots']['Insert']['polygon_coordinates'],
        status: 'available',
      })
      .select('id, plot_identifier, polygon_coordinates, status')
      .single()

    setSaving(false)
    if (error) { showToast(error.message, 'err'); return }

    const newPlot: PlotRecord = {
      id: data.id,
      plot_identifier: data.plot_identifier,
      polygon_coordinates: data.polygon_coordinates as number[][] | null,
      status: data.status,
    }
    setPlots((prev) => [...prev, newPlot])
    if (mapRef.current) {
      drawGroupRef.current?.clearLayers()
      addPolygonToMap(mapRef.current, newPlot)
    }
    setDrawVertices([])
    setPendingIdentifier('')
    setMode('VIEW')
    showToast(`Plot ${newPlot.plot_identifier} saved`, 'ok')
  }

  // Attach the freshly drawn polygon to an existing (previously unmapped) plot.
  async function handleSaveDrawForPlot() {
    if (!drawTargetPlotId || drawVertices.length < 3) return
    const target = plotsRef.current.find((p) => p.id === drawTargetPlotId)
    if (!target) { showToast('Plot no longer exists', 'err'); return }

    setSaving(true)
    const supabase = createBrowserClient()
    const coords = [...drawVertices]
    const { error } = await supabase
      .from('plots')
      .update({
        polygon_coordinates: coords as unknown as Database['public']['Tables']['plots']['Update']['polygon_coordinates'],
      })
      .eq('id', drawTargetPlotId)

    setSaving(false)
    if (error) { showToast(error.message, 'err'); return }

    const mappedPlot: PlotRecord = { ...target, polygon_coordinates: coords }
    setPlots((prev) => prev.map((p) => p.id === mappedPlot.id ? mappedPlot : p))
    if (mapRef.current) {
      drawGroupRef.current?.clearLayers()
      const existing = polygonLayerRef.current.get(mappedPlot.id)
      if (existing) { existing.remove(); polygonLayerRef.current.delete(mappedPlot.id) }
      addPolygonToMap(mapRef.current, mappedPlot)
    }
    setDrawVertices([])
    setDrawTargetPlotId(null)
    setMode('VIEW')
    showToast(`Polygon added to ${mappedPlot.plot_identifier}`, 'ok')
  }

  async function handleSaveEdit() {
    if (!selectedPlotId) return
    const err = validateIdentifier(editIdentifier, selectedPlotId)
    if (err) { setIdentifierError(err); return }

    setSaving(true)
    const supabase = createBrowserClient()
    const updatedCoords = [...editCoordsRef.current]
    const { error } = await supabase
      .from('plots')
      .update({
        plot_identifier: editIdentifier.trim(),
        polygon_coordinates: updatedCoords as unknown as Database['public']['Tables']['plots']['Update']['polygon_coordinates'],
      })
      .eq('id', selectedPlotId)

    setSaving(false)
    if (error) { showToast(error.message, 'err'); return }

    const plotId = selectedPlotId
    setPlots((prev) => prev.map((p) => p.id === plotId ? { ...p, plot_identifier: editIdentifier.trim(), polygon_coordinates: updatedCoords } : p))
    polygonLayerRef.current.get(plotId)?.setTooltipContent(editIdentifier.trim())
    showToast('Plot updated', 'ok')
    exitEdit()
  }

  async function handleDeletePlot() {
    if (!selectedPlotId) return
    setSaving(true)
    const supabase = createBrowserClient()
    const { error } = await supabase.from('plots').delete().eq('id', selectedPlotId)
    setSaving(false)
    if (error) { showToast(error.message, 'err'); return }

    const plotId = selectedPlotId
    const poly = polygonLayerRef.current.get(plotId)
    if (poly) { poly.remove(); polygonLayerRef.current.delete(plotId) }
    setPlots((prev) => prev.filter((p) => p.id !== plotId))
    showToast('Plot deleted', 'ok')
    exitEdit()
  }

  // Clear a plot's polygon WITHOUT deleting the plot — it returns to "unmapped"
  // so it can be redrawn from the list. (The realtime UPDATE handler already
  // treats an empty polygon_coordinates as "remove from map".)
  async function handleRemovePolygon() {
    if (!selectedPlotId) return
    setSaving(true)
    const supabase = createBrowserClient()
    const plotId = selectedPlotId
    const { error } = await supabase
      .from('plots')
      .update({ polygon_coordinates: null })
      .eq('id', plotId)
    setSaving(false)
    if (error) { showToast(error.message, 'err'); return }

    const poly = polygonLayerRef.current.get(plotId)
    if (poly) { poly.remove(); polygonLayerRef.current.delete(plotId) }
    setPlots((prev) => prev.map((p) => p.id === plotId ? { ...p, polygon_coordinates: null } : p))
    showToast('Polygon removed — plot kept as unmapped', 'ok')
    exitEdit()
  }

  async function handleBulkDelete() {
    if (selectedPlotIds.size === 0) return
    setBulkSaving(true)
    const supabase = createBrowserClient()
    const ids = Array.from(selectedPlotIds)
    const { error } = await supabase.from('plots').delete().in('id', ids)
    setBulkSaving(false)
    if (error) { showToast(error.message, 'err'); return }

    ids.forEach((plotId) => {
      const poly = polygonLayerRef.current.get(plotId)
      if (poly) { poly.remove(); polygonLayerRef.current.delete(plotId) }
    })
    setPlots((prev) => prev.filter((p) => !ids.includes(p.id)))
    showToast(`Deleted ${ids.length} plot${ids.length !== 1 ? 's' : ''}`, 'ok')
    exitMultiSelect()
  }

  async function handleSaveMultiMove() {
    setBulkSaving(true)
    const supabase = createBrowserClient()

    const results = await Promise.all(
      Array.from(multiEditCoordsRef.current.entries()).map(([plotId, coords]) =>
        supabase.from('plots').update({
          polygon_coordinates: coords as unknown as Database['public']['Tables']['plots']['Update']['polygon_coordinates'],
        }).eq('id', plotId)
      )
    )

    const failed = results.filter((r) => r.error)
    setBulkSaving(false)

    if (failed.length > 0) {
      showToast(`${failed.length} update(s) failed`, 'err')
      return
    }

    const saved = new Map(multiEditCoordsRef.current)
    setPlots((prev) => prev.map((p) => {
      const newCoords = saved.get(p.id)
      return newCoords ? { ...p, polygon_coordinates: newCoords } : p
    }))
    showToast(`Moved ${saved.size} plots`, 'ok')
    setMode('MULTISELECT')
  }

  const selectedPlot = plots.find((p) => p.id === selectedPlotId)
  const drawTargetPlot = plots.find((p) => p.id === drawTargetPlotId)
  const unmappedCount = plots.reduce((n, p) => n + (p.polygon_coordinates?.length ? 0 : 1), 0)

  // ─── Render ───────────────────────────────────────────────────────────────────
  return (
    <div className="flex h-full">
      {/* Map */}
      <div className="relative flex-1 bg-gray-100">
        <div ref={containerRef} className="absolute inset-0" />

        <div className="absolute top-3 left-3 z-[1000] bg-white/90 backdrop-blur-sm border border-gray-200 rounded-md px-2.5 py-1 text-xs font-medium text-gray-600 shadow-sm select-none">
          {mode === 'VIEW' && 'View — click a polygon to edit'}
          {mode === 'DRAW' && (drawTargetPlot
            ? `Drawing polygon for ${drawTargetPlot.plot_identifier} — ${drawVertices.length} vertex${drawVertices.length !== 1 ? 'es' : ''}`
            : `Drawing — ${drawVertices.length} vertex${drawVertices.length !== 1 ? 'es' : ''}`)}
          {mode === 'CLOSING' && (drawTargetPlot ? `Confirm polygon for ${drawTargetPlot.plot_identifier}` : 'Name this plot')}
          {mode === 'EDIT' && (movePolygonMode ? `Moving: ${selectedPlot?.plot_identifier ?? ''}` : `Editing: ${selectedPlot?.plot_identifier ?? ''}`)}
          {mode === 'MULTISELECT' && `Select — ${selectedPlotIds.size} selected`}
          {mode === 'MULTISELECT_MOVE' && `Moving ${selectedPlotIds.size} plots — drag any highlighted plot`}
        </div>
      </div>

      {/* Sidebar */}
      <div className="w-64 bg-white border-l border-gray-200 flex flex-col shrink-0 overflow-hidden">
        <div className="px-4 py-3 border-b border-gray-200">
          <h2 className="text-sm font-semibold text-gray-900">Polygon Tool</h2>
          <p className="text-xs text-gray-400 mt-0.5">
            {plots.length} plot{plots.length !== 1 ? 's' : ''} in this project
            {unmappedCount > 0 && (
              <span className="text-amber-600"> · {unmappedCount} unmapped</span>
            )}
          </p>
        </div>

        <div className="px-4 py-3 border-b border-gray-200 space-y-2">

          {/* ── VIEW ── */}
          {mode === 'VIEW' && (
            <>
              <button
                onClick={enterDrawMode}
                className="w-full px-3 py-1.5 bg-gray-900 text-white text-sm font-medium rounded-md hover:bg-gray-800 transition-colors"
              >
                + New Plot
              </button>
              {plots.length > 1 && (
                <button
                  onClick={enterMultiSelect}
                  className="w-full px-3 py-1.5 border border-gray-300 text-gray-700 text-sm rounded-md hover:bg-gray-50 transition-colors"
                >
                  ⊞ Select Multiple
                </button>
              )}
              {unmappedCount > 0 && (
                <p className="text-xs text-amber-600 leading-snug">
                  {unmappedCount} plot{unmappedCount !== 1 ? 's' : ''} without a polygon.
                  Pick {unmappedCount !== 1 ? 'one' : 'it'} in the list below (marked{' '}
                  <span className="font-medium">Draw</span>) to map {unmappedCount !== 1 ? 'them' : 'it'}.
                </p>
              )}
            </>
          )}

          {/* ── DRAW ── */}
          {mode === 'DRAW' && (
            <>
              {drawTargetPlot && (
                <div className="rounded-md bg-gray-50 border border-gray-200 px-2.5 py-2">
                  <p className="text-xs text-gray-500">Drawing polygon for</p>
                  <p className="text-sm font-semibold text-gray-900">{drawTargetPlot.plot_identifier}</p>
                </div>
              )}
              <p className="text-xs text-gray-500">
                {drawVertices.length === 0
                  ? 'Click on the map to add vertices'
                  : `${drawVertices.length} vertex${drawVertices.length !== 1 ? 'es' : ''}. Need at least 3.`}
              </p>
              {drawVertices.length > 0 && (
                <button
                  onClick={() => setDrawVertices((prev) => prev.slice(0, -1))}
                  className="w-full px-3 py-1.5 border border-gray-300 text-gray-700 text-sm rounded-md hover:bg-gray-50 transition-colors"
                >
                  ↩ Undo Last Point
                </button>
              )}
              <button
                onClick={closePolygon}
                disabled={drawVertices.length < 3}
                className="w-full px-3 py-1.5 bg-blue-600 text-white text-sm font-medium rounded-md hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              >
                {drawTargetPlot ? 'Close Polygon' : 'Close & Name'}
              </button>
              <button onClick={cancelDraw} className="w-full px-3 py-1.5 border border-gray-300 text-gray-700 text-sm rounded-md hover:bg-gray-50 transition-colors">
                Cancel (Esc)
              </button>
            </>
          )}

          {/* ── CLOSING (map onto existing plot) ── */}
          {mode === 'CLOSING' && drawTargetPlot && (
            <>
              <div className="rounded-md bg-gray-50 border border-gray-200 px-2.5 py-2">
                <p className="text-xs text-gray-500">Adding a polygon to</p>
                <p className="text-sm font-semibold text-gray-900">{drawTargetPlot.plot_identifier}</p>
              </div>
              <button
                onClick={handleSaveDrawForPlot}
                disabled={saving}
                className="w-full px-3 py-1.5 bg-gray-900 text-white text-sm font-medium rounded-md hover:bg-gray-800 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              >
                {saving ? 'Saving…' : 'Save Polygon'}
              </button>
              <button onClick={cancelDraw} className="w-full px-3 py-1.5 border border-gray-300 text-gray-700 text-sm rounded-md hover:bg-gray-50 transition-colors">
                Cancel (Esc)
              </button>
            </>
          )}

          {/* ── CLOSING (new plot) ── */}
          {mode === 'CLOSING' && !drawTargetPlot && (
            <>
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">Plot Identifier</label>
                <input
                  type="text"
                  value={pendingIdentifier}
                  onChange={(e) => { setPendingIdentifier(e.target.value); setIdentifierError(null) }}
                  onKeyDown={(e) => { if (e.key === 'Enter') handleSaveDraw() }}
                  placeholder="e.g. P1-01"
                  autoFocus
                  className="w-full px-2.5 py-1.5 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-gray-900 focus:border-transparent"
                />
                {identifierError && <p className="mt-1 text-xs text-red-600">{identifierError}</p>}
                <p className="mt-1 text-xs text-gray-400">Alphanumeric + hyphens only. Unique per project. Set the phase later in bulk edit.</p>
              </div>
              <button
                onClick={handleSaveDraw}
                disabled={saving || !pendingIdentifier.trim()}
                className="w-full px-3 py-1.5 bg-gray-900 text-white text-sm font-medium rounded-md hover:bg-gray-800 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              >
                {saving ? 'Saving…' : 'Save Plot'}
              </button>
              <button onClick={cancelDraw} className="w-full px-3 py-1.5 border border-gray-300 text-gray-700 text-sm rounded-md hover:bg-gray-50 transition-colors">
                Cancel (Esc)
              </button>
            </>
          )}

          {/* ── EDIT ── */}
          {mode === 'EDIT' && selectedPlot && (
            <>
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">Plot Identifier</label>
                <input
                  type="text"
                  value={editIdentifier}
                  onChange={(e) => { setEditIdentifier(e.target.value); setIdentifierError(null) }}
                  className="w-full px-2.5 py-1.5 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-gray-900 focus:border-transparent"
                />
                {identifierError && <p className="mt-1 text-xs text-red-600">{identifierError}</p>}
              </div>

              <div className="flex items-center gap-1.5 text-xs text-gray-500">
                <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: STATUS_COLORS[selectedPlot.status] }} />
                <span className="capitalize">{selectedPlot.status}</span>
              </div>

              <div className="flex gap-1.5">
                <button
                  onClick={() => { setMovePolygonMode(false); setSelectedHandleIdx(null); selectedHandleIdxRef.current = null }}
                  className={`flex-1 px-2 py-1.5 text-xs font-medium rounded-md transition-colors ${!movePolygonMode ? 'bg-gray-900 text-white' : 'border border-gray-300 text-gray-600 hover:bg-gray-50'}`}
                >
                  Edit Points
                </button>
                <button
                  onClick={() => { setMovePolygonMode(true); setSelectedHandleIdx(null); selectedHandleIdxRef.current = null }}
                  className={`flex-1 px-2 py-1.5 text-xs font-medium rounded-md transition-colors ${movePolygonMode ? 'bg-gray-900 text-white' : 'border border-gray-300 text-gray-600 hover:bg-gray-50'}`}
                >
                  Move All
                </button>
              </div>

              <p className="text-xs text-gray-400">
                {movePolygonMode ? 'Drag the polygon to reposition it.' : selectedHandleIdx !== null ? `Point ${selectedHandleIdx + 1} selected.` : 'Drag a point to reshape. Click to select.'}
              </p>

              {!movePolygonMode && selectedHandleIdx !== null && editCoordsRef.current.length > 3 && (
                <button onClick={deleteSelectedHandle} className="w-full px-3 py-1.5 border border-orange-200 text-orange-700 text-sm rounded-md hover:bg-orange-50 transition-colors">
                  Delete Point {selectedHandleIdx + 1}
                </button>
              )}

              <button onClick={handleSaveEdit} disabled={saving} className="w-full px-3 py-1.5 bg-gray-900 text-white text-sm font-medium rounded-md hover:bg-gray-800 disabled:opacity-40 transition-colors">
                {saving ? 'Saving…' : 'Save Changes'}
              </button>

              {!confirmRemovePolygon ? (
                <button onClick={() => { setConfirmRemovePolygon(true); setConfirmDelete(false) }} className="w-full px-3 py-1.5 border border-amber-300 text-amber-700 text-sm rounded-md hover:bg-amber-50 transition-colors">
                  Remove Polygon
                </button>
              ) : (
                <div className="border border-amber-300 rounded-md p-2.5 space-y-1.5 bg-amber-50">
                  <p className="text-xs text-amber-800 font-medium">Remove the polygon from &ldquo;{selectedPlot.plot_identifier}&rdquo;? The plot is kept and can be redrawn.</p>
                  <button onClick={handleRemovePolygon} disabled={saving} className="w-full px-3 py-1 bg-amber-600 text-white text-xs font-medium rounded hover:bg-amber-700 disabled:opacity-40 transition-colors">
                    {saving ? 'Removing…' : 'Yes, Remove Polygon'}
                  </button>
                  <button onClick={() => setConfirmRemovePolygon(false)} className="w-full px-3 py-1 border border-amber-300 text-amber-700 text-xs rounded hover:bg-white transition-colors">Cancel</button>
                </div>
              )}

              {!confirmDelete ? (
                <button onClick={() => { setConfirmDelete(true); setConfirmRemovePolygon(false) }} className="w-full px-3 py-1.5 border border-red-200 text-red-600 text-sm rounded-md hover:bg-red-50 transition-colors">
                  Delete Plot
                </button>
              ) : (
                <div className="border border-red-200 rounded-md p-2.5 space-y-1.5 bg-red-50">
                  <p className="text-xs text-red-700 font-medium">Delete &ldquo;{selectedPlot.plot_identifier}&rdquo;? Cannot be undone.</p>
                  <button onClick={handleDeletePlot} disabled={saving} className="w-full px-3 py-1 bg-red-600 text-white text-xs font-medium rounded hover:bg-red-700 disabled:opacity-40 transition-colors">
                    {saving ? 'Deleting…' : 'Yes, Delete'}
                  </button>
                  <button onClick={() => setConfirmDelete(false)} className="w-full px-3 py-1 border border-red-200 text-red-600 text-xs rounded hover:bg-white transition-colors">Cancel</button>
                </div>
              )}

              <button onClick={exitEdit} className="w-full px-3 py-1.5 border border-gray-300 text-gray-700 text-sm rounded-md hover:bg-gray-50 transition-colors">
                Done (Esc)
              </button>
            </>
          )}

          {/* ── MULTISELECT ── */}
          {mode === 'MULTISELECT' && (
            <>
              <p className="text-xs text-gray-500">
                Click plots on the map or in the list below to select them.
              </p>

              {selectedPlotIds.size > 0 && !confirmBulkDelete && (
                <>
                  <p className="text-xs font-medium text-gray-700">{selectedPlotIds.size} plot{selectedPlotIds.size !== 1 ? 's' : ''} selected</p>
                  <button
                    onClick={() => setMode('MULTISELECT_MOVE')}
                    className="w-full px-3 py-1.5 bg-blue-600 text-white text-sm font-medium rounded-md hover:bg-blue-700 transition-colors"
                  >
                    Move ({selectedPlotIds.size})
                  </button>
                  <button
                    onClick={() => setConfirmBulkDelete(true)}
                    className="w-full px-3 py-1.5 border border-red-200 text-red-600 text-sm rounded-md hover:bg-red-50 transition-colors"
                  >
                    Delete ({selectedPlotIds.size})
                  </button>
                  <button
                    onClick={() => setSelectedPlotIds(new Set())}
                    className="w-full px-3 py-1.5 border border-gray-300 text-gray-600 text-sm rounded-md hover:bg-gray-50 transition-colors"
                  >
                    Clear selection
                  </button>
                </>
              )}

              {confirmBulkDelete && (
                <div className="border border-red-200 rounded-md p-2.5 space-y-1.5 bg-red-50">
                  <p className="text-xs text-red-700 font-medium">
                    Delete {selectedPlotIds.size} plot{selectedPlotIds.size !== 1 ? 's' : ''}? Cannot be undone.
                  </p>
                  <button
                    onClick={handleBulkDelete}
                    disabled={bulkSaving}
                    className="w-full px-3 py-1 bg-red-600 text-white text-xs font-medium rounded hover:bg-red-700 disabled:opacity-40 transition-colors"
                  >
                    {bulkSaving ? 'Deleting…' : 'Yes, Delete All'}
                  </button>
                  <button onClick={() => setConfirmBulkDelete(false)} className="w-full px-3 py-1 border border-red-200 text-red-600 text-xs rounded hover:bg-white transition-colors">
                    Cancel
                  </button>
                </div>
              )}

              <button onClick={exitMultiSelect} className="w-full px-3 py-1.5 border border-gray-300 text-gray-700 text-sm rounded-md hover:bg-gray-50 transition-colors">
                Done (Esc)
              </button>
            </>
          )}

          {/* ── MULTISELECT_MOVE ── */}
          {mode === 'MULTISELECT_MOVE' && (
            <>
              <p className="text-xs text-gray-500">
                Drag any highlighted plot to move all {selectedPlotIds.size} selected plots together.
              </p>
              <button
                onClick={handleSaveMultiMove}
                disabled={bulkSaving}
                className="w-full px-3 py-1.5 bg-gray-900 text-white text-sm font-medium rounded-md hover:bg-gray-800 disabled:opacity-40 transition-colors"
              >
                {bulkSaving ? 'Saving…' : 'Save Move'}
              </button>
              <button
                onClick={cancelMultiMove}
                disabled={bulkSaving}
                className="w-full px-3 py-1.5 border border-gray-300 text-gray-700 text-sm rounded-md hover:bg-gray-50 transition-colors"
              >
                Cancel (Esc)
              </button>
            </>
          )}
        </div>

        {/* Plot list */}
        <div className="flex-1 overflow-y-auto px-4 py-3">
          <p className="text-xs font-medium text-gray-500 uppercase tracking-wide mb-2">Plots</p>
          {plots.length === 0 && <p className="text-xs text-gray-400">No plots yet. Draw one!</p>}
          {plots.map((plot) => {
            const isMultiSelected = selectedPlotIds.has(plot.id)
            const unmapped = !plot.polygon_coordinates?.length
            return (
              <button
                key={plot.id}
                onClick={() => {
                  if (mode === 'MULTISELECT') {
                    if (unmapped) return // nothing to move/highlight without a polygon
                    setSelectedPlotIds((prev) => {
                      const next = new Set(prev)
                      next.has(plot.id) ? next.delete(plot.id) : next.add(plot.id)
                      return next
                    })
                  } else if (mode === 'VIEW' || mode === 'EDIT') {
                    if (unmapped) {
                      startDrawForPlot(plot.id)
                      return
                    }
                    setSelectedPlotId(plot.id)
                    setMode('EDIT')
                    const poly = polygonLayerRef.current.get(plot.id)
                    if (poly && mapRef.current) mapRef.current.fitBounds(poly.getBounds(), { maxZoom: 2 })
                  }
                }}
                disabled={mode === 'MULTISELECT' && unmapped}
                className={`w-full text-left px-2.5 py-2 rounded-md mb-0.5 text-sm transition-colors flex items-center gap-2 ${
                  mode === 'MULTISELECT' && unmapped
                    ? 'text-gray-300 cursor-not-allowed'
                    : mode === 'MULTISELECT'
                    ? isMultiSelected ? 'bg-blue-50 text-blue-900 font-medium' : 'text-gray-700 hover:bg-gray-50'
                    : selectedPlotId === plot.id ? 'bg-gray-100 font-medium text-gray-900' : 'text-gray-700 hover:bg-gray-50'
                }`}
              >
                {mode === 'MULTISELECT' ? (
                  <span className={`w-3.5 h-3.5 rounded border-[1.5px] flex items-center justify-center shrink-0 ${isMultiSelected ? 'bg-blue-600 border-blue-600' : 'border-gray-400'}`}>
                    {isMultiSelected && (
                      <svg className="w-2.5 h-2.5 text-white" viewBox="0 0 10 8" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M1 4l2.5 3L9 1" />
                      </svg>
                    )}
                  </span>
                ) : unmapped ? (
                  <span className="w-2 h-2 rounded-full border border-dashed border-amber-500 shrink-0" />
                ) : (
                  <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: STATUS_COLORS[plot.status] }} />
                )}
                <span className="truncate">{plot.plot_identifier}</span>
                {unmapped && mode !== 'MULTISELECT' && (
                  <span className="ml-auto shrink-0 text-[10px] font-medium text-amber-600 border border-amber-200 bg-amber-50 rounded px-1.5 py-0.5">
                    Draw
                  </span>
                )}
              </button>
            )
          })}
        </div>
      </div>

      {/* Toast */}
      {toast && (
        <div className={`fixed bottom-4 right-4 z-[9999] px-4 py-2 rounded-md text-sm font-medium text-white shadow-lg ${toast.type === 'ok' ? 'bg-gray-900' : 'bg-red-600'}`}>
          {toast.msg}
        </div>
      )}
    </div>
  )
}

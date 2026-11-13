'use client'

import { useEffect, useRef, useState } from 'react'
import maplibregl from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'

interface MapPinPickerProps {
  latitude: number | null
  longitude: number | null
  onPinChange: (lat: number, lng: number) => void
}

const MAPTILER_KEY = process.env.NEXT_PUBLIC_MAPTILER_KEY
const STYLES = {
  // Street map and satellite-with-labels (hybrid) — both Maptiler styles.
  map: `https://api.maptiler.com/maps/streets-v2/style.json?key=${MAPTILER_KEY}`,
  satellite: `https://api.maptiler.com/maps/hybrid/style.json?key=${MAPTILER_KEY}`,
} as const

type StyleKey = keyof typeof STYLES

export default function MapPinPicker({ latitude, longitude, onPinChange }: MapPinPickerProps) {
  const wrapperRef = useRef<HTMLDivElement>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<maplibregl.Map | null>(null)
  const markerRef = useRef<maplibregl.Marker | null>(null)
  // true when a map click caused the last lat/lng change — skip flyTo for those
  const clickOriginRef = useRef(false)
  // the basemap currently applied to the map; starts as the init style. Compared
  // (rather than a one-shot "skip first run" flag) so it survives React Strict
  // Mode's double-invoke — otherwise setStyle fires on the still-loading initial
  // map and blanks it.
  const appliedStyleRef = useRef<StyleKey>('map')
  const [styleKey, setStyleKey] = useState<StyleKey>('map')

  // ─── Map init (once) ─────────────────────────────────────────────────────────
  useEffect(() => {
    if (!containerRef.current) return

    const container = containerRef.current

    const stopWheel = (e: WheelEvent) => { e.stopPropagation(); e.preventDefault() }
    container.addEventListener('wheel', stopWheel, { passive: false })

    const hasPin = latitude !== null && longitude !== null
    const center: [number, number] = hasPin ? [longitude!, latitude!] : [78.9629, 20.5937]

    const map = new maplibregl.Map({
      container,
      style: STYLES.map,
      center,
      zoom: hasPin ? 10 : 4,
      // Cap zoom: past ~18 the free satellite imagery has no more native
      // resolution, so zooming further only upscales the last tile into blur.
      maxZoom: 18,
      scrollZoom: true,
      dragPan: true,
      dragRotate: false,
    })

    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right')
    // Maximise the whole picker (map + toggle). pseudo:true = CSS-based expand to
    // fill the browser window, NOT the native OS fullscreen takeover.
    map.addControl(
      new maplibregl.FullscreenControl({ container: wrapperRef.current ?? undefined, pseudo: true }),
      'top-right'
    )
    mapRef.current = map

    if (hasPin) {
      markerRef.current = new maplibregl.Marker({ color: '#111827' })
        .setLngLat([longitude!, latitude!])
        .addTo(map)
    }

    map.on('click', (e) => {
      const { lat, lng } = e.lngLat
      if (markerRef.current) {
        markerRef.current.setLngLat([lng, lat])
      } else {
        markerRef.current = new maplibregl.Marker({ color: '#111827' })
          .setLngLat([lng, lat])
          .addTo(map)
      }
      // flag so the sync effect knows not to flyTo — map is already centred here
      clickOriginRef.current = true
      onPinChange(lat, lng)
    })

    return () => {
      container.removeEventListener('wheel', stopWheel)
      map.remove()
      mapRef.current = null
      markerRef.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // ─── Swap basemap when the Map/Satellite toggle changes ──────────────────────
  // setStyle reloads only the basemap; the DOM marker, controls and click handler
  // all persist (they live on the map instance, not the style), and the camera is
  // kept by default.
  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    if (appliedStyleRef.current === styleKey) return // no real change → don't reload
    appliedStyleRef.current = styleKey
    map.setStyle(STYLES[styleKey])
  }, [styleKey])

  // ─── Sync marker + view when lat/lng typed into the inputs ───────────────────
  useEffect(() => {
    const map = mapRef.current
    if (!map) return

    // If the change came from a map click, don't flyTo (map is already there)
    if (clickOriginRef.current) {
      clickOriginRef.current = false
      return
    }

    if (
      latitude === null || longitude === null ||
      isNaN(latitude) || isNaN(longitude) ||
      !isFinite(latitude) || !isFinite(longitude) ||
      // MapLibre's setLngLat THROWS outside these ranges, which would crash the
      // whole form mid-typing (e.g. "129" on the way to "12.9").
      Math.abs(latitude) > 90 || Math.abs(longitude) > 180
    ) return

    const lngLat: [number, number] = [longitude, latitude]

    if (markerRef.current) {
      markerRef.current.setLngLat(lngLat)
    } else {
      markerRef.current = new maplibregl.Marker({ color: '#111827' })
        .setLngLat(lngLat)
        .addTo(map)
    }

    map.flyTo({ center: lngLat, zoom: Math.max(map.getZoom(), 12), duration: 600 })
  }, [latitude, longitude])

  return (
    <div
      ref={wrapperRef}
      className="relative w-full h-80 rounded-md overflow-hidden border border-gray-300"
    >
      {/* h-full (not absolute inset-0): MapLibre forces position:relative on this
          element, which would cancel inset-0's top/bottom and collapse height to 0. */}
      <div ref={containerRef} style={{ touchAction: 'none' }} className="w-full h-full" />

      {/* Map / Satellite toggle */}
      <div
        className="absolute top-2 left-2 z-10 flex rounded-md overflow-hidden border border-gray-300 shadow-sm"
        onPointerDown={(e) => e.stopPropagation()}
      >
        {(['map', 'satellite'] as const).map((key) => (
          <button
            key={key}
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              setStyleKey(key)
            }}
            className={`px-3 py-1.5 text-xs font-medium transition-colors ${
              styleKey === key
                ? 'bg-gray-900 text-white'
                : 'bg-white text-gray-700 hover:bg-gray-50'
            }`}
          >
            {key === 'map' ? 'Map' : 'Satellite'}
          </button>
        ))}
      </div>
    </div>
  )
}

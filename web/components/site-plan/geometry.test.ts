import { describe, expect, test } from 'vitest'
import { normalizePolygon, polygonCentroid } from './geometry'
import { fromLeafletCoords, toLeafletCoords } from '@/lib/leaflet-coords'

// Pins CLAUDE.md "Polygon Coordinates": DB y is Leaflet lat (0 = image BOTTOM);
// SVG y runs top-down, so y_svg = imageH - y_db.
describe('normalizePolygon (DB → SVG)', () => {
  const W = 1000
  const H = 800

  test('flips y: a plot drawn near the image BOTTOM in Leaflet renders near the SVG bottom', () => {
    const db: [number, number][] = [[100, 10], [200, 10], [200, 50], [100, 50]]
    expect(normalizePolygon(db, W, H)).toEqual([[100, 790], [200, 790], [200, 750], [100, 750]])
  })

  test('x is passed through unchanged', () => {
    const out = normalizePolygon([[0, 0], [500, 0], [999, 400]], W, H)!
    expect(out.map(([x]) => x)).toEqual([0, 500, 999])
  })

  test('clamps points outside the image', () => {
    expect(normalizePolygon([[-5, -5], [1200, 900], [10, 10]], W, H)).toEqual([[0, 800], [1000, 0], [10, 790]])
  })

  test('rejects malformed input instead of drawing garbage', () => {
    expect(normalizePolygon(null, W, H)).toBeNull()
    expect(normalizePolygon([[1, 1], [2, 2]], W, H)).toBeNull() // < 3 points
    expect(normalizePolygon([[1, 1], [2, 2], [Number.NaN, 3]], W, H)).toBeNull()
  })

  test('accepts numeric strings from JSONB', () => {
    expect(normalizePolygon([['1', '1'], ['2', '2'], ['3', '3']] as unknown as [number, number][], 10, 10))
      .toEqual([[1, 9], [2, 8], [3, 7]])
  })
})

describe('Leaflet editor round-trip (admin)', () => {
  test('DB [x, y] ↔ Leaflet [lat, lng] is lossless for integer pixels', () => {
    const db: [number, number][] = [[120, 40], [300, 40], [300, 220]]
    const latLngs = toLeafletCoords(db).map(([lat, lng]) => ({ lat, lng }))
    expect(fromLeafletCoords(latLngs as never)).toEqual(db)
  })
})

describe('polygonCentroid', () => {
  test('square centroid is its centre', () => {
    expect(polygonCentroid([[0, 0], [10, 0], [10, 10], [0, 10]])).toEqual([5, 5])
  })
})

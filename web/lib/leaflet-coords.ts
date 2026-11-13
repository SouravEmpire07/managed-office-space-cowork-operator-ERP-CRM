import type L from 'leaflet'

// DB stores polygon_coordinates as [[x, y], ...] where x = pixels from the LEFT edge
// and y = the Leaflet lat value: 0 is the image BOTTOM, imageH is the image TOP
// (the opposite of SVG/CSS). SVG/canvas renderers must use y_svg = imageH - y_db.
// Leaflet CRS.Simple maps: lat = y (vertical), lng = x (horizontal).

export type PixelCoord = [number, number]

export function toLeafletCoords(dbCoords: PixelCoord[]): [number, number][] {
  return dbCoords.map(([x, y]) => [y, x] as [number, number])
}

export function fromLeafletCoords(latLngs: L.LatLng[]): PixelCoord[] {
  return latLngs.map((ll) => [Math.round(ll.lng), Math.round(ll.lat)])
}

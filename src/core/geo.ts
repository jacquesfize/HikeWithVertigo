import type { Bounds, LonLat } from './types'

const R = 6378137
const rad = Math.PI / 180

export const mercatorX = (lon: number) => R * lon * rad
export const mercatorY = (lat: number) => R * Math.log(Math.tan(Math.PI / 4 + (lat * rad) / 2))
/** Local metres per Mercator metre. */
export const localScale = (origin: LonLat) => Math.cos(origin.lat * rad)

export function toLocal(p: LonLat, origin: LonLat): { x: number; y: number } {
  const k = localScale(origin)
  return { x: (mercatorX(p.lon) - mercatorX(origin.lon)) * k, y: (mercatorY(p.lat) - mercatorY(origin.lat)) * k }
}

export function toLonLat(x: number, y: number, origin: LonLat): LonLat {
  const k = localScale(origin)
  const my = mercatorY(origin.lat) + y / k
  return { lon: origin.lon + x / k / R / rad, lat: (2 * Math.atan(Math.exp(my / R)) - Math.PI / 2) / rad }
}

export function toMercatorBounds(b: Bounds, origin: LonLat): Bounds {
  const k = localScale(origin)
  const ox = mercatorX(origin.lon)
  const oy = mercatorY(origin.lat)
  return { minX: ox + b.minX / k, minY: oy + b.minY / k, maxX: ox + b.maxX / k, maxY: oy + b.maxY / k }
}

export const longestSide = (b: Bounds) => Math.max(b.maxX - b.minX, b.maxY - b.minY)

/** Square of this side around a point, moved to stay inside the bounds; shorter sides are kept whole. */
export function cropBounds(b: Bounds, centre: { x: number; y: number }, side: number): Bounds {
  const range = (min: number, max: number, middle: number): [number, number] => {
    if (max - min <= side) return [min, max]
    const start = Math.min(Math.max(middle - side / 2, min), max - side)
    return [start, start + side]
  }
  const [minX, maxX] = range(b.minX, b.maxX, centre.x)
  const [minY, maxY] = range(b.minY, b.maxY, centre.y)
  return { minX, minY, maxX, maxY }
}

export function padBounds(b: Bounds, pad: number): Bounds {
  return { minX: b.minX - pad, minY: b.minY - pad, maxX: b.maxX + pad, maxY: b.maxY + pad }
}

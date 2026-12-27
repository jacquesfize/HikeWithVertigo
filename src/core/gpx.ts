import { ANALYSIS } from './config'
import type { GpxErrorCode, GpxPoint, LonLat, ParsedGpx } from './types'

const MIN_LENGTH = 100

export class GpxError extends Error {
  constructor(public readonly code: GpxErrorCode) {
    super(code)
  }
}

const rad = Math.PI / 180

/** Great-circle distance in metres. */
export function haversine(a: LonLat, b: LonLat): number {
  const s =
    Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lon - a.lon) * rad) / 2) ** 2
  return 2 * 6371008.8 * Math.asin(Math.min(1, Math.sqrt(s)))
}

/** Prefixes vary between exporters (<gpx:trk>), so only local names are compared. */
const localName = (el: Element) => (el.localName || el.tagName).replace(/^.*:/, '').toLowerCase()
const children = (el: Element, name: string) => Array.from(el.children).filter((c) => localName(c) === name)
const text = (el: Element | undefined) => el?.textContent?.trim() || null

/** Number('') is 0, which would put a point without coordinates in the Gulf of Guinea. */
const number = (value: string | null) => (value === null || value.trim() === '' ? NaN : Number(value))

function readPoints(nodes: Element[]): GpxPoint[] {
  const points: GpxPoint[] = []
  for (const node of nodes) {
    const lat = number(node.getAttribute('lat'))
    const lon = number(node.getAttribute('lon'))
    // Web Mercator stops near 85 degrees
    if (!(Math.abs(lat) <= 85 && Math.abs(lon) <= 180)) continue
    const last = points[points.length - 1]
    if (last && last.lat === lat && last.lon === lon) continue
    const ele = number(text(children(node, 'ele')[0]))
    points.push({ lat, lon, ele: Number.isFinite(ele) ? ele : null })
  }
  return points
}

/**
 * Diagonal of the area covered, gaps included, km. The length alone does not limit the
 * terrain to load: far-apart segments, or a line across the date line, add almost nothing to it.
 */
function extentKm(segments: GpxPoint[][]): number {
  let minLat = 90, maxLat = -90, minLon = 180, maxLon = -180
  for (const p of segments.flat()) {
    minLat = Math.min(minLat, p.lat)
    maxLat = Math.max(maxLat, p.lat)
    minLon = Math.min(minLon, p.lon)
    maxLon = Math.max(maxLon, p.lon)
  }
  const widest = minLat <= 0 && maxLat >= 0 ? 0 : Math.min(Math.abs(minLat), Math.abs(maxLat))
  return 111.32 * Math.hypot(maxLat - minLat, (maxLon - minLon) * Math.cos(widest * rad))
}

/** Tracks first, planned routes otherwise. Needs a DOM: call it on the main thread. */
export function parseGpx(xml: string): ParsedGpx {
  let root: Element | null
  try {
    // Text before the XML declaration (BOM, blank line) is common and harmless
    const doc = new DOMParser().parseFromString(xml.replace(/^[\uFEFF\s]+/, ''), 'application/xml')
    if (doc.getElementsByTagName('parsererror').length) throw new GpxError('invalid')
    root = doc.documentElement
  } catch {
    throw new GpxError('invalid')
  }
  if (!root || localName(root) !== 'gpx') throw new GpxError('invalid')

  const tracks = children(root, 'trk')
  const routes = children(root, 'rte')
  const usable = (list: GpxPoint[][]) => list.filter((s) => s.length > 1)
  let owners = tracks
  let segments = usable(tracks.flatMap((t) => children(t, 'trkseg').map((s) => readPoints(children(s, 'trkpt')))))
  if (!segments.length) {
    owners = routes
    segments = usable(routes.map((r) => readPoints(children(r, 'rtept'))))
  }
  if (!segments.length) throw new GpxError('empty')

  let length = 0
  for (const s of segments) for (let i = 1; i < s.length; i++) length += haversine(s[i - 1]!, s[i]!)
  if (length < MIN_LENGTH) throw new GpxError('too-short')
  if (length > ANALYSIS.maxLengthKm * 1000 || extentKm(segments) > ANALYSIS.maxExtentKm) throw new GpxError('too-long')

  const metadata = children(root, 'metadata')[0]
  const name = text(owners.flatMap((o) => children(o, 'name'))[0]) ?? (metadata ? text(children(metadata, 'name')[0]) : null)
  return { name, segments }
}

import { ANALYSIS } from './config'
import { toLocal, toLonLat } from './geo'
import type { Bounds, GpxPoint, LonLat, ParsedGpx, TrackSample, TrekStats } from './types'

/** Points closer than this are GPS jitter while standing still, metres. */
const JITTER = 2
/** Corners sharper than this are real switchbacks: smoothing leaves them alone, degrees. */
const CORNER = 50
/** Climbs smaller than this are treated as height noise, metres. */
const HYSTERESIS = 5

export function gpxOrigin(gpx: ParsedGpx): LonLat {
  let minLon = Infinity, maxLon = -Infinity, minLat = Infinity, maxLat = -Infinity
  for (const s of gpx.segments) {
    for (const p of s) {
      minLon = Math.min(minLon, p.lon)
      maxLon = Math.max(maxLon, p.lon)
      minLat = Math.min(minLat, p.lat)
      maxLat = Math.max(maxLat, p.lat)
    }
  }
  return { lon: (minLon + maxLon) / 2, lat: (minLat + maxLat) / 2 }
}

/** Fills unknown heights from known neighbours; stays NaN when nothing is known. */
export function fillGaps(values: ArrayLike<number>): number[] {
  const out = Array.from(values)
  let last = -1
  for (let i = 0; i < out.length; i++) {
    if (!Number.isFinite(out[i])) continue
    for (let j = last + 1; j < i; j++) {
      out[j] = last < 0 ? out[i]! : out[last]! + ((out[i]! - out[last]!) * (j - last)) / (i - last)
    }
    last = i
  }
  if (last >= 0) for (let j = last + 1; j < out.length; j++) out[j] = out[last]!
  return out
}

function smoothLine(line: { x: number; y: number }[]): { x: number; y: number }[] {
  return line.map((p, i) => {
    const a = line[i - 1]
    const b = line[i + 1]
    if (!a || !b) return p
    let turn = Math.abs(Math.atan2(b.y - p.y, b.x - p.x) - Math.atan2(p.y - a.y, p.x - a.x))
    if (turn > Math.PI) turn = 2 * Math.PI - turn
    if (turn > (CORNER * Math.PI) / 180) return p
    return { x: (a.x + 2 * p.x + b.x) / 4, y: (a.y + 2 * p.y + b.y) / 4 }
  })
}

function resample(points: GpxPoint[], origin: LonLat): { x: number; y: number; ele: number; d: number }[] {
  const raw = points.map((p) => ({ ...toLocal(p, origin), ele: p.ele ?? NaN }))
  const line = raw.filter((_, i) => i === 0)
  for (let i = 1; i < raw.length; i++) {
    const p = raw[i]!
    const q = line[line.length - 1]!
    if (Math.hypot(p.x - q.x, p.y - q.y) >= JITTER) line.push(p)
  }
  if (line.length < 2) return []
  const ele = fillGaps(line.map((p) => p.ele))
  const at = [0]
  for (let i = 1; i < line.length; i++) {
    at.push(at[i - 1]! + Math.hypot(line[i]!.x - line[i - 1]!.x, line[i]!.y - line[i - 1]!.y))
  }
  const length = at[at.length - 1]!
  // Both ends stay exact, so the step is adjusted slightly
  const count = Math.max(1, Math.round(length / ANALYSIS.step))
  const out = []
  let j = 1
  for (let i = 0; i <= count; i++) {
    const d = (length * i) / count
    while (j < line.length - 1 && at[j]! < d) j++
    const a = line[j - 1]!
    const b = line[j]!
    const t = Math.min(1, Math.max(0, (d - at[j - 1]!) / (at[j]! - at[j - 1]!)))
    out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, ele: ele[j - 1]! + (ele[j]! - ele[j - 1]!) * t, d })
  }
  return out
}

/** One sample every ~10 m. Heights come from the GPX (NaN if absent) until terrain replaces them. */
export function buildTrack(gpx: ParsedGpx, origin: LonLat): TrackSample[] {
  const samples: TrackSample[] = []
  let walked = 0
  let segment = 0
  for (const points of gpx.segments) {
    const line = resample(points, origin)
    if (!line.length) continue
    const smooth = smoothLine(line)
    line.forEach((p, i) => {
      const { x, y } = smooth[i]!
      samples.push({ x, y, ...toLonLat(x, y, origin), ele: p.ele, dist: walked + p.d, segment })
    })
    walked += line[line.length - 1]!.d
    segment++
  }
  return samples
}

export function trackBounds(points: { x: number; y: number }[]): Bounds {
  const b = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity }
  for (const p of points) {
    b.minX = Math.min(b.minX, p.x)
    b.minY = Math.min(b.minY, p.y)
    b.maxX = Math.max(b.maxX, p.x)
    b.maxY = Math.max(b.maxY, p.y)
  }
  return b
}

/** [start, end] inclusive sample indexes of each GPX segment. */
export function segmentRanges(samples: { segment: number }[]): [number, number][] {
  const ranges: [number, number][] = []
  for (let i = 0; i < samples.length; i++) {
    if (i === 0 || samples[i]!.segment !== samples[i - 1]!.segment) ranges.push([i, i])
    else ranges[ranges.length - 1]![1] = i
  }
  return ranges
}

/** `heights` may be steadier than samples[].ele (see computeMetrics); used for climbs only. */
export function trackStats(samples: TrackSample[], heights: ArrayLike<number> = samples.map((s) => s.ele)): TrekStats {
  let ascent = 0, descent = 0, minEle = Infinity, maxEle = -Infinity
  for (const s of samples) {
    minEle = Math.min(minEle, s.ele)
    maxEle = Math.max(maxEle, s.ele)
  }
  for (const [start, end] of segmentRanges(samples)) {
    // Height only counts once it has moved clearly away from the last turning point
    let low = heights[start]!, high = low
    let direction = 0
    for (let i = start + 1; i <= end; i++) {
      const h = heights[i]!
      if (direction >= 0 && h > high) {
        if (direction > 0) ascent += h - high
        high = h
      }
      if (direction <= 0 && h < low) {
        if (direction < 0) descent += low - h
        low = h
      }
      if (direction >= 0 && high - h >= HYSTERESIS) {
        direction = -1
        descent += high - h
        low = h
      } else if (direction <= 0 && h - low >= HYSTERESIS) {
        direction = 1
        ascent += h - low
        high = h
      }
    }
  }
  return { length: samples[samples.length - 1]?.dist ?? 0, ascent, descent, minEle, maxEle }
}

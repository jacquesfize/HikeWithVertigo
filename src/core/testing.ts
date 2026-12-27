import { PRESETS } from './config'
import { toLonLat } from './geo'
import { computeMetrics, type HeightAt } from './metrics'
import { trackBounds, trackStats } from './track'
import type { PresetKey, TrackSample, TrekAnalysis, VertigoSettings } from './types'

/** Invented tracks and terrain for tests. */
export const ORIGIN = { lon: 5.85, lat: 45.3 }

export function track(points: { x: number; y: number }[], segment = 0, from = 0): TrackSample[] {
  let dist = from
  return points.map((p, i) => {
    if (i) dist += Math.hypot(p.x - points[i - 1]!.x, p.y - points[i - 1]!.y)
    return { ...p, ...toLonLat(p.x, p.y, ORIGIN), ele: 0, dist, segment }
  })
}

/** Walks north along x = offset. */
export const north = (n = 50, x = 0) => track(Array.from({ length: n }, (_, i) => ({ x, y: i * 10 })))

export function trekOn(samples: TrackSample[], terrain: HeightAt): TrekAnalysis {
  const { metrics, heights } = computeMetrics(samples, () => terrain)
  return {
    name: null, origin: ORIGIN, bounds: trackBounds(samples), samples, metrics,
    stats: trackStats(samples, heights), terrain: 'ign', osmAvailable: true,
  }
}

export const preset = (key: PresetKey = 'sensitive'): VertigoSettings => ({ preset: key, weights: { ...PRESETS[key].weights } })

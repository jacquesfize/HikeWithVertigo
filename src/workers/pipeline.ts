import { ANALYSIS } from '@/core/config'
import { longestSide, padBounds } from '@/core/geo'
import { computeMetrics, gridSampler, type HeightAt } from '@/core/metrics'
import { buildTrack, fillGaps, gpxOrigin, trackBounds, trackStats } from '@/core/track'
import type { AnalysisProgress, Bounds, LonLat, ParsedGpx, TrackSample, TrekAnalysis } from '@/core/types'
import type { PatchedGrid } from '@/services/elevation'
import type { OsmFacts } from '@/services/overpass'

/** Terrain is loaded in tiles along the trail, never as one grid; longest side in metres. */
const CHUNK = 400
/** Rays start up to gpsError off the track; the rest is interpolation margin. */
const MARGIN = ANALYSIS.reach + ANALYSIS.gpsError + 4
/** Below this share, unknown IGN cells are holes rather than a border. */
const MINOR = 0.02

export interface AnalysisSources {
  grid(bounds: Bounds, origin: LonLat, cellSize: number, signal?: AbortSignal): Promise<PatchedGrid>
  osm(samples: TrackSample[], origin: LonLat, signal?: AbortSignal): Promise<OsmFacts[] | null>
}

/** Consecutive samples whose surroundings fit in one terrain request. */
export function terrainChunks(samples: TrackSample[]): { start: number; end: number; bounds: Bounds }[] {
  const chunks: { start: number; end: number; bounds: Bounds }[] = []
  let start = 0
  let box = trackBounds([])
  samples.forEach((s, i) => {
    const grown = {
      minX: Math.min(box.minX, s.x), minY: Math.min(box.minY, s.y), maxX: Math.max(box.maxX, s.x), maxY: Math.max(box.maxY, s.y),
    }
    if (i > start && longestSide(grown) > CHUNK - 2 * MARGIN) {
      chunks.push({ start, end: i - 1, bounds: padBounds(box, MARGIN) })
      start = i
      box = { minX: s.x, minY: s.y, maxX: s.x, maxY: s.y }
    } else box = grown
  })
  if (samples.length) chunks.push({ start, end: samples.length - 1, bounds: padBounds(box, MARGIN) })
  return chunks
}

export async function runAnalysis(
  gpx: ParsedGpx, sources: AnalysisSources, onProgress: (p: AnalysisProgress) => void = () => {}, signal?: AbortSignal,
): Promise<TrekAnalysis> {
  const origin = gpxOrigin(gpx)
  const samples = buildTrack(gpx, origin)
  if (samples.length < 2) throw new Error('Track too short')
  const chunks = terrainChunks(samples)

  onProgress({ step: 'terrain', ratio: 0 })
  const osm = sources.osm(samples, origin, signal).catch(() => null)
  let done = 0
  let failure: unknown
  const grids = await Promise.all(
    chunks.map(async (c) => {
      const grid = await sources.grid(c.bounds, origin, ANALYSIS.terrainCell, signal).catch((e: unknown) => {
        failure = e
        return null
      })
      onProgress({ step: 'terrain', ratio: ++done / chunks.length })
      return grid
    }),
  )
  signal?.throwIfAborted()
  if (grids.every((g) => g === null)) throw failure instanceof Error ? failure : new Error('No terrain')

  onProgress({ step: 'osm', ratio: 0 })
  const facts = await osm
  signal?.throwIfAborted()
  onProgress({ step: 'osm', ratio: 1 })

  onProgress({ step: 'metrics', ratio: 0 })
  const nowhere: HeightAt = () => NaN
  const terrain: HeightAt[] = []
  chunks.forEach((c, k) => {
    const at = grids[k] ? gridSampler(grids[k]) : nowhere
    for (let i = c.start; i <= c.end; i++) terrain.push(at)
  })
  // Segment ends are kept as the only known heights when a whole segment is underground
  const inside = (i: number) => samples[i - 1]?.segment === samples[i]!.segment && samples[i + 1]?.segment === samples[i]!.segment
  const inTunnel = (i: number) => !!facts?.[i]?.tunnel && inside(i)
  const onBridge = (i: number) => !!facts?.[i]?.equipment.includes('bridge') && inside(i)
  const { metrics, heights } = computeMetrics(samples, (i) => terrain[i]!, inTunnel, onBridge)
  const ground = samples.map((s, i) => {
    if (inTunnel(i)) return NaN
    if (onBridge(i)) return heights[i]!
    const h = terrain[i]!(s.x, s.y)
    return Number.isFinite(h) ? h : s.ele
  })
  fillGaps(ground).forEach((h, i) => (samples[i]!.ele = h))
  facts?.forEach(({ equipment, roadBridge, sac }, i) => Object.assign(metrics[i]!, { equipment, roadBridge, sac }))
  onProgress({ step: 'metrics', ratio: 1 })

  // A chunk without any terrain also lowers confidence
  const patched = grids.map((g) => g?.patched ?? 1)
  return {
    name: gpx.name, origin, bounds: trackBounds(samples), samples, metrics,
    stats: trackStats(samples, heights),
    terrain: patched.every((p) => p <= MINOR) ? 'ign' : patched.every((p) => p >= 1) ? 'terrarium' : 'mixed',
    osmAvailable: facts !== null,
  }
}

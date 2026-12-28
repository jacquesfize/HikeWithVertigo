import type { PointMetrics, ScoredTrek, Section, TrackSample, TrekAnalysis } from '@/core/types'
import { toLonLat } from '@/core/geo'

/** Invented 3 km trek with two sections, for tests and isolated work. Never shipped. */
export function fixtureTrek(): { trek: TrekAnalysis; scored: ScoredTrek } {
  const origin = { lon: 5.85, lat: 45.308 }
  const n = 301
  const samples: TrackSample[] = Array.from({ length: n }, (_, i) => {
    const x = i * 9 - 1350
    const y = Math.sin(i / 25) * 220
    return { x, y, ...toLonLat(x, y, origin), ele: 1400 + i * 2 + Math.sin(i / 10) * 12, dist: i * 10, segment: 0 }
  })
  const metrics: PointMetrics[] = samples.map((_, i) => {
    const cliff = i >= 120 && i <= 150
    const ridge = i >= 220 && i <= 232
    return {
      dropLeft: ridge ? 18 : 1, dropRight: cliff ? 45 : ridge ? 22 : 2,
      slopeLeft: ridge ? 48 : 8, slopeRight: cliff ? 68 : ridge ? 52 : 12,
      edgeLeft: ridge ? 4 : 30, edgeRight: cliff ? 3 : ridge ? 5 : 30,
      gradient: 11, equipment: cliff && i > 140 ? ['cable'] : [], roadBridge: false, sac: cliff ? 3 : 2,
    }
  })
  const make = (start: number, end: number, rest: Omit<Section, 'id' | 'start' | 'end' | 'startDist' | 'endDist' | 'length'>): Section => ({
    id: `${start}-${end}`, start, end, startDist: start * 10, endDist: end * 10, length: (end - start) * 10, ...rest,
  })
  const sections: Section[] = [
    make(120, 150, {
      level: 4, peakScore: 91, peak: 135, maxDrop: 45, side: 'right',
      reasons: [{ factor: 'drop', value: 45, side: 'right' }, { factor: 'slope', value: 68, side: 'right' }, { factor: 'equipment', value: 0, equipment: ['cable'] }],
    }),
    make(220, 232, {
      level: 2, peakScore: 58, peak: 226, maxDrop: 22, side: 'both',
      reasons: [{ factor: 'ridge', value: 18, side: 'both' }],
    }),
  ]
  const scores = new Float32Array(n)
  const levels = new Uint8Array(n)
  for (const s of sections) for (let i = s.start; i <= s.end; i++) { scores[i] = s.peakScore; levels[i] = s.level }
  return {
    trek: {
      name: 'Fixture', origin, samples, metrics,
      bounds: { minX: -1350, minY: -220, maxX: 1350, maxY: 220 },
      stats: { length: 3000, ascent: 640, descent: 40, minEle: 1400, maxEle: 2000 },
      terrain: 'ign', osmAvailable: true,
    },
    scored: { scores, levels, sections },
  }
}

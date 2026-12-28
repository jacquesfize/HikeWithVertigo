import { ANALYSIS } from '@/core/config'
import { toLocal } from '@/core/geo'
import { headings } from '@/core/metrics'
import type { Equipment, LonLat, TrackSample } from '@/core/types'
import { request } from './http'

const SERVERS = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter']
const TIMEOUT = 15_000
/** Largest angle between the track and a path that can be the same trail, degrees. */
const MAX_ANGLE = 40
/** Bonus in metres for staying on the same OSM way, so parallel paths do not alternate. */
const STAY = 3
const TRAILS = ['path', 'footway', 'steps', 'bridleway', 'via_ferrata', 'ladder']
/** Matched so that a walk along a road is not mistaken for the path beside it. */
const ROADS = ['track', 'cycleway', 'pedestrian', 'living_street', 'service', 'residential', 'unclassified', 'road', 'tertiary', 'secondary', 'primary']
const SAC: Record<string, number> = {
  strolling: 1, hiking: 1, mountain_hiking: 2, demanding_mountain_hiking: 3,
  alpine_hiking: 4, demanding_alpine_hiking: 5, difficult_alpine_hiking: 6,
}

type Tags = Record<string, string>
export interface OsmElement {
  type: 'way' | 'node' | 'relation'
  id: number
  tags?: Tags
  lat?: number
  lon?: number
  geometry?: ({ lat: number; lon: number } | null)[]
}
export interface OsmFacts { equipment: Equipment[]; roadBridge: boolean; sac: number | null; tunnel: boolean }

type XY = { x: number; y: number }

function distanceToSegment(p: XY, a: XY, b: XY): number {
  const dx = b.x - a.x, dy = b.y - a.y
  const l = dx * dx + dy * dy
  const t = l ? Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l)) : 0
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy)
}

/** Side of the map squares asked for, in squares per degree: about 2 km. */
const SQUARES = 50
/** Margin around the trail when choosing squares, degrees: more than osmMatch everywhere the app works. */
const PAD = 0.0004

/**
 * Asks for whole map squares, never for the route: the trail itself stays in the browser
 * and is matched here. Neighbouring squares of a row are merged to keep the query short.
 */
export function buildQuery(samples: TrackSample[]): string {
  const rows = new Map<number, Set<number>>()
  for (const s of samples) {
    const padLon = PAD / Math.cos((s.lat * Math.PI) / 180)
    for (const lat of [s.lat - PAD, s.lat + PAD]) {
      for (const lon of [s.lon - padLon, s.lon + padLon]) {
        const row = Math.floor(lat * SQUARES)
        if (!rows.has(row)) rows.set(row, new Set())
        rows.get(row)!.add(Math.floor(lon * SQUARES))
      }
    }
  }
  const edge = (index: number) => (index / SQUARES).toFixed(2)
  const highways = `[highway~"^(${[...TRAILS, ...ROADS].join('|')})$"]`
  const parts: string[] = []
  for (const [row, columns] of [...rows].sort((a, b) => a[0] - b[0])) {
    const list = [...columns].sort((a, b) => a - b)
    for (let i = 0; i < list.length; i++) {
      const first = list[i]!
      while (list[i + 1] === list[i]! + 1) i++
      const box = `(${edge(row)},${edge(first)},${edge(row + 1)},${edge(list[i]! + 1)})`
      parts.push(`way${box}${highways};node${box}[~"^(safety_rope|ladder|rungs)$"~"."];node${box}[highway=ladder];`)
    }
  }
  return `[out:json][timeout:${TIMEOUT / 1000}];(${parts.join('')});out tags geom;`
}

const yes = (value: string | undefined) => value !== undefined && value !== 'no'

/** Boardwalks sit on the ground. */
const isBridge = (tags: Tags) => yes(tags.bridge) && tags.bridge !== 'boardwalk'
const isRoadBridge = (tags: Tags) => isBridge(tags) && ROADS.includes(tags.highway ?? '')

function equipmentOf(tags: Tags): Equipment[] {
  const list: Equipment[] = []
  if (tags.highway === 'via_ferrata' || yes(tags.via_ferrata_scale)) list.push('via-ferrata')
  if (tags.highway === 'ladder' || yes(tags.ladder) || yes(tags.rungs)) list.push('ladder')
  if (yes(tags.safety_rope)) list.push('cable')
  if (yes(tags.assisted_trail)) list.push('assisted')
  if (isBridge(tags) && TRAILS.includes(tags.highway ?? '')) list.push('bridge')
  return list
}

/** Assigns OSM tags to the samples that really walk on each way. */
export function matchOsm(samples: TrackSample[], elements: OsmElement[], origin: LonLat): OsmFacts[] {
  const facts: OsmFacts[] = samples.map(() => ({ equipment: [], roadBridge: false, sac: null, tunnel: false }))
  const ahead = headings(samples)
  const ways = elements
    .filter((e) => e.type === 'way' && e.tags && (e.geometry?.length ?? 0) > 1)
    .map((e) => {
      const line = e.geometry!.filter((p) => p !== null).map((p) => toLocal(p, origin))
      const xs = line.map((p) => p.x), ys = line.map((p) => p.y)
      const pad = ANALYSIS.osmMatch
      return {
        line, tags: e.tags!, used: false,
        minX: Math.min(...xs) - pad, maxX: Math.max(...xs) + pad, minY: Math.min(...ys) - pad, maxY: Math.max(...ys) + pad,
      }
    })
  type Way = (typeof ways)[number]

  /** Distance to the closest part of the way going in the same direction, or Infinity. */
  function compatible(p: XY, heading: XY, way: Way): number {
    if (p.x < way.minX || p.x > way.maxX || p.y < way.minY || p.y > way.maxY) return Infinity
    let best = Infinity
    for (let i = 1; i < way.line.length; i++) {
      const a = way.line[i - 1]!, b = way.line[i]!
      const d = distanceToSegment(p, a, b)
      if (d > ANALYSIS.osmMatch || d >= best) continue
      const l = Math.hypot(b.x - a.x, b.y - a.y)
      if (!l) continue
      const cos = Math.abs(((b.x - a.x) * heading.x + (b.y - a.y) * heading.y) / l)
      if (cos >= Math.cos((MAX_ANGLE * Math.PI) / 180)) best = d
    }
    return best
  }

  const matched: (Way | null)[] = []
  samples.forEach((s, i) => {
    let best: Way | null = null
    let cost = Infinity
    const previous = i > 0 && samples[i - 1]!.segment === s.segment ? matched[i - 1] : null
    for (const way of ways) {
      const c = compatible(s, ahead[i]!, way) - (way === previous ? STAY : 0)
      if (c < cost) {
        cost = c
        best = way
      }
    }
    matched.push(best)
    if (!best) return
    best.used = true
    facts[i]!.equipment = equipmentOf(best.tags)
    facts[i]!.roadBridge = isRoadBridge(best.tags)
    facts[i]!.sac = SAC[best.tags.sac_scale ?? ''] ?? null
    facts[i]!.tunnel = yes(best.tags.tunnel) && best.tags.tunnel !== 'culvert'
  })

  const nearest = (p: XY) => {
    let index = -1
    let distance: number = ANALYSIS.osmMatch
    samples.forEach((s, i) => {
      const d = Math.hypot(s.x - p.x, s.y - p.y)
      if (d <= distance) {
        distance = d
        index = i
      }
    })
    return index
  }
  const add = (i: number, list: Equipment[]) => {
    facts[i]!.equipment = [...new Set([...facts[i]!.equipment, ...list])]
  }
  const touches = (p: XY, way: Way) => way.line.some((q) => Math.hypot(p.x - q.x, p.y - q.y) < 1)

  // Ladders and bridges are often shorter than the gap between two samples
  for (const way of ways) {
    const equipment = equipmentOf(way.tags)
    const roadBridge = isRoadBridge(way.tags)
    if (way.used || !(equipment.length || roadBridge)) continue
    const first = way.line[0]!, last = way.line[way.line.length - 1]!
    const length = Math.hypot(last.x - first.x, last.y - first.y)
    if (length > 2 * ANALYSIS.step) continue
    const i = nearest({ x: (first.x + last.x) / 2, y: (first.y + last.y) / 2 })
    if (i < 0 || !Number.isFinite(compatible(samples[i]!, ahead[i]!, way))) continue
    // Both ends must continue on ways the trail follows, or it belongs to another path
    const joined = [first, last].every((end) => ways.some((w) => w.used && touches(end, w)))
    if (!joined) continue
    add(i, equipment)
    if (roadBridge) facts[i]!.roadBridge = true
  }
  for (const e of elements) {
    if (e.type !== 'node' || !e.tags || e.lat === undefined || e.lon === undefined) continue
    const p = toLocal({ lat: e.lat, lon: e.lon }, origin)
    const i = nearest(p)
    if (i >= 0 && ways.some((w) => w.used && touches(p, w))) add(i, equipmentOf(e.tags))
  }
  return facts
}

/** Null when no server answers: the analysis then relies on terrain alone. */
export async function loadOsm(samples: TrackSample[], origin: LonLat, signal?: AbortSignal): Promise<OsmFacts[] | null> {
  const body = new URLSearchParams({ data: buildQuery(samples) })
  for (const server of SERVERS) {
    try {
      const answer = await request(server, (r) => r.json() as Promise<{ elements?: OsmElement[]; remark?: string }>, {
        signal, timeout: TIMEOUT, retry: false, init: { method: 'POST', body },
      })
      // Overpass reports its own timeouts inside a normal answer
      if (!Array.isArray(answer.elements) || /error/i.test(answer.remark ?? '')) throw new Error(answer.remark)
      return matchOsm(samples, answer.elements, origin)
    } catch {
      signal?.throwIfAborted()
    }
  }
  return null
}

import { ANALYSIS } from './config'
import { fillGaps, segmentRanges } from './track'
import type { HeightGrid, PointMetrics, TrackSample } from './types'

const deg = 180 / Math.PI
/** Directions looked at on each side, degrees away from straight sideways. */
const FAN = [-40, -15, 0, 15, 40].map((a) => ({ along: Math.sin(a / deg), across: Math.cos(a / deg) }))
/** Ground rising this much hides whatever lies behind it, metres. */
const WALL = 3
/** Slope a walkable path can have between two samples before its position looks wrong. */
const WALKABLE = 0.7

/** Height at a local position, bilinear between cell centres. NaN if unknown. */
export type HeightAt = (x: number, y: number) => number

export function gridSampler(grid: HeightGrid): HeightAt {
  const { bounds, width, height, data } = grid
  const sx = width / (bounds.maxX - bounds.minX)
  const sy = height / (bounds.maxY - bounds.minY)
  return (x, y) => {
    if (!(x >= bounds.minX && x <= bounds.maxX && y >= bounds.minY && y <= bounds.maxY)) return NaN
    const cx = Math.min(width - 1, Math.max(0, (x - bounds.minX) * sx - 0.5))
    const cy = Math.min(height - 1, Math.max(0, (bounds.maxY - y) * sy - 0.5))
    const x0 = Math.floor(cx), y0 = Math.floor(cy)
    const x1 = Math.min(width - 1, x0 + 1), y1 = Math.min(height - 1, y0 + 1)
    const tx = cx - x0, ty = cy - y0
    let sum = 0, weight = 0
    const add = (h: number, w: number) => {
      if (w > 0 && Number.isFinite(h)) {
        sum += h * w
        weight += w
      }
    }
    add(data[y0 * width + x0]!, (1 - tx) * (1 - ty))
    add(data[y0 * width + x1]!, tx * (1 - ty))
    add(data[y1 * width + x0]!, (1 - tx) * ty)
    add(data[y1 * width + x1]!, tx * ty)
    return weight >= 0.5 ? sum / weight : NaN
  }
}

/** Walking direction as a unit vector, steadied over ~40 m and never across segments. */
export function headings(samples: TrackSample[]): { x: number; y: number }[] {
  const out: { x: number; y: number }[] = []
  for (const [start, end] of segmentRanges(samples)) {
    for (let i = start; i <= end; i++) {
      let x = 0, y = 0
      for (const [reach, weight] of [[1, 2], [2, 1]] as const) {
        const a = samples[Math.max(start, i - reach)]!
        const b = samples[Math.min(end, i + reach)]!
        const l = Math.hypot(b.x - a.x, b.y - a.y) || 1
        x += ((b.x - a.x) / l) * weight
        y += ((b.y - a.y) / l) * weight
      }
      let l = Math.hypot(x, y)
      if (l < 0.2) {
        // Hairpin: both ends cancel out, so use the way in
        const a = samples[Math.max(start, i - 1)]!
        const b = samples[i > start ? i : Math.min(end, i + 1)]!
        x = b.x - a.x
        y = b.y - a.y
        l = Math.hypot(x, y)
      }
      out.push(l > 0 ? { x: x / l, y: y / l } : { x: 1, y: 0 })
    }
  }
  return out
}

/** Possible GPS shifts: a 4 m lattice within gpsError. The first one is "no shift". */
const SHIFTS = (() => {
  const list: { x: number; y: number }[] = [{ x: 0, y: 0 }]
  const step = ANALYSIS.gpsError / 2
  for (const x of [-2, -1, 0, 1, 2]) {
    for (const y of [-2, -1, 0, 1, 2]) if ((x || y) && x * x + y * y <= 4) list.push({ x: x * step, y: y * step })
  }
  return list
})()

/**
 * Next to a cliff a few metres of GPS error put the track in mid-air or on top of the
 * wall. Nobody walks up and down a cliff every 10 m, so this looks for the smallest,
 * steadiest shift (within gpsError) that makes the height profile walkable. Taking the
 * worst height around each point instead would turn a wall above the path into a void.
 */
function placeOnTerrain(samples: TrackSample[], heightAt: (i: number) => HeightAt): { x: number; y: number; h: number }[] {
  const n = SHIFTS.length
  const placed: { x: number; y: number; h: number }[] = []
  const shiftCost = SHIFTS.map((s) => 0.3 * (Math.hypot(s.x, s.y) / ANALYSIS.gpsError) ** 2)
  const changeCost = SHIFTS.map((a) => SHIFTS.map((b) => 0.8 * (Math.hypot(a.x - b.x, a.y - b.y) / ANALYSIS.gpsError) ** 2))
  for (const [start, end] of segmentRanges(samples)) {
    const count = end - start + 1
    const heights = new Float64Array(count * n)
    const from = new Uint8Array(count * n)
    let cost = Float64Array.from(shiftCost)
    for (let k = 0; k < count; k++) {
      const s = samples[start + k]!
      const at = heightAt(start + k)
      for (let j = 0; j < n; j++) heights[k * n + j] = at(s.x + SHIFTS[j]!.x, s.y + SHIFTS[j]!.y)
      if (k === 0) continue
      const step = Math.max(1, s.dist - samples[start + k - 1]!.dist)
      const next = new Float64Array(n)
      for (let j = 0; j < n; j++) {
        let best = Infinity
        for (let i = 0; i < n; i++) {
          const rise = Math.abs(heights[k * n + j]! - heights[(k - 1) * n + i]!) / step
          const c = cost[i]! + changeCost[i]![j]! + (rise > WALKABLE ? rise - WALKABLE : 0)
          if (c < best) {
            best = c
            from[k * n + j] = i
          }
        }
        // Unknown ground must not look attractive just because it has no slope
        next[j] = best + shiftCost[j]! + (Number.isNaN(heights[k * n + j]!) ? 1 : 0)
      }
      cost = next
    }
    let j = cost.indexOf(Math.min(...cost))
    const path: number[] = []
    for (let k = count - 1; k >= 0; k--) {
      path.push(j)
      j = from[k * n + j]!
    }
    path.reverse().forEach((shift, k) => {
      const s = samples[start + k]!
      placed.push({ x: s.x + SHIFTS[shift]!.x, y: s.y + SHIFTS[shift]!.y, h: heights[k * n + shift]! })
    })
  }
  return placed
}

/** Best-fit slope of the height over ~60 m, as a ratio. */
function gradients(samples: TrackSample[], heights: number[]): number[] {
  const out: number[] = []
  for (const [start, end] of segmentRanges(samples)) {
    for (let i = start; i <= end; i++) {
      const a = Math.max(start, i - 3)
      const b = Math.min(end, i + 3)
      let n = 0, sd = 0, sh = 0, sdd = 0, sdh = 0
      for (let j = a; j <= b; j++) {
        const h = heights[j]!
        if (!Number.isFinite(h)) continue
        const d = samples[j]!.dist - samples[i]!.dist
        n++
        sd += d
        sh += h
        sdd += d * d
        sdh += d * h
      }
      const spread = n * sdd - sd * sd
      out.push(n > 1 && spread > 0 ? (n * sdh - sd * sh) / spread : 0)
    }
  }
  return out
}

interface SideView { drop: number; slope: number; edge: number }

const STEP = ANALYSIS.cell
const STEPS = Math.round(ANALYSIS.reach / STEP)
const WINDOW = Math.round(ANALYSIS.slopeWindow / STEP)
const EDGE = Math.tan(ANALYSIS.edgeSlope / deg)

function lookSideways(
  at: HeightAt, p: { x: number; y: number; h: number }, heading: { x: number; y: number }, side: 1 | -1, gradient: number,
): SideView {
  const drops: number[] = [], slopes: number[] = [], edges: number[] = []
  const line = new Float64Array(STEPS + 1)
  for (const { along, across } of FAN) {
    const dx = heading.x * along - heading.y * across * side
    const dy = heading.y * along + heading.x * across * side
    // The path's own descent is not a void beside it
    const own = Math.max(-1, Math.min(0, gradient * along))
    let drop = 0, slope = 0, edge: number = ANALYSIS.reach
    line.fill(NaN)
    for (let k = 0; k <= STEPS; k++) {
      const d = k * STEP
      const h = k === 0 ? p.h : at(p.x + dx * d, p.y + dy * d)
      if (!Number.isFinite(h)) continue
      const rel = h - p.h - own * d
      if (rel > WALL) break
      line[k] = rel
      if (-rel > drop) drop = -rel
      const before = k >= WINDOW ? line[k - WINDOW]! : NaN
      // Coming back down from a bump to path level is not a drop
      if (rel >= 0 || !Number.isFinite(before)) continue
      const fall = (before - rel) / ANALYSIS.slopeWindow
      if (fall > slope) slope = fall
      if (fall >= EDGE && edge === ANALYSIS.reach) {
        edge = d - ANALYSIS.slopeWindow
        // The window reaches ahead: move to where the ground actually breaks
        for (let j = k - WINDOW; j < k; j++) {
          if (line[j]! - line[j + 1]! >= EDGE * STEP) {
            edge = j * STEP
            break
          }
        }
      }
    }
    drops.push(drop)
    slopes.push(slope)
    edges.push(edge)
  }
  // Two directions must agree, so a single bad cell cannot create a cliff
  drops.sort((a, b) => b - a)
  slopes.sort((a, b) => b - a)
  edges.sort((a, b) => a - b)
  return { drop: drops[1]!, slope: Math.atan(slopes[1]!) * deg, edge: edges[1]! }
}

export interface MetricsResult {
  metrics: PointMetrics[]
  /** Height of the path at each sample, steadier than the raw terrain beside cliffs. */
  heights: number[]
}

/**
 * Pure. `heightAt(i)` gives the terrain around sample i. Unknown terrain yields no drop.
 * In a tunnel the terrain is the mountain above, so its heights are interpolated instead.
 * On a footbridge it is the gap below: the path goes straight from bank to bank, and the void is
 * measured from there.
 */
export function computeMetrics(
  samples: TrackSample[], heightAt: (i: number) => HeightAt, inTunnel: (i: number) => boolean = () => false,
  onBridge: (i: number) => boolean = () => false,
): MetricsResult {
  // The gap under a bridge says nothing about where the path is
  const placed = placeOnTerrain(samples, (i) => (onBridge(i) ? () => NaN : heightAt(i)))
  const ahead = headings(samples)
  const known = placed.map((p, i) => (inTunnel(i) || onBridge(i) ? NaN : Number.isFinite(p.h) ? p.h : samples[i]!.ele))
  const heights: number[] = []
  for (const [start, end] of segmentRanges(samples)) heights.push(...fillGaps(known.slice(start, end + 1)))
  samples.forEach((s, i) => {
    if (!onBridge(i)) return
    // Short bridges are matched to the nearest sample, which may stand on higher ground
    const h = heightAt(i)(s.x, s.y)
    if (h > heights[i]!) heights[i] = h
    placed[i] = { x: s.x, y: s.y, h: heights[i]! }
  })
  const slope = gradients(samples, heights)
  const metrics = samples.map((_, i): PointMetrics => {
    const p = placed[i]!
    const none = { drop: 0, slope: 0, edge: ANALYSIS.reach as number }
    const valid = Number.isFinite(p.h) && !inTunnel(i)
    const left = valid ? lookSideways(heightAt(i), p, ahead[i]!, 1, slope[i]!) : none
    const right = valid ? lookSideways(heightAt(i), p, ahead[i]!, -1, slope[i]!) : none
    return {
      dropLeft: left.drop, dropRight: right.drop,
      slopeLeft: left.slope, slopeRight: right.slope,
      edgeLeft: left.edge, edgeRight: right.edge,
      gradient: Math.atan(slope[i]!) * deg,
      equipment: [], roadBridge: false, sac: null,
    }
  })
  return { metrics, heights }
}

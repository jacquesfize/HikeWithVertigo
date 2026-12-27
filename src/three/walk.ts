import { BufferAttribute, BufferGeometry, Color, Mesh, MeshBasicMaterial } from 'three'
import { LEVEL_COLORS, LEVEL_WIDTH } from '@/core/config'
import type { Bounds, Level, Section, TrackSample } from '@/core/types'
import { inside } from './camera'
import type { HeightAt } from './terrain'

export const EYE_HEIGHT = 1.7
/** Metres between two path points. */
const STEP = 1
const HEADING_REACH = 12

export interface WalkPose { x: number; y: number; eye: number; heading: number; pitch: number }

export interface WalkPath {
  /** Part of the section covered by the detailed terrain, 0-1. */
  readonly from: number
  readonly to: number
  /** Section length in metres. */
  readonly length: number
  /** Smoothed path on the ground, one point per metre, with the sample each one belongs to. */
  readonly points: { x: number; y: number; sample: number }[]
  /** Heading in radians, 0 = north, clockwise. Pitch follows the slope of the path, up positive. */
  at(ratio: number): WalkPose
}

/** Weighted average over +-radius; the window shrinks at the ends so they stay in place. */
export function gaussian(values: Float64Array, radius: number): Float64Array {
  const weights = Array.from({ length: radius + 1 }, (_, k) => Math.exp(-2 * (k / radius) ** 2))
  return values.map((_, i) => {
    const reach = Math.min(radius, i, values.length - 1 - i)
    let sum = values[i]!
    let total = 1
    for (let k = 1; k <= reach; k++) {
      sum += weights[k]! * (values[i - k]! + values[i + k]!)
      total += 2 * weights[k]!
    }
    return sum / total
  })
}

/** Smooth curve that never goes below the input. */
export function smoothAbove(values: Float64Array, radius: number): Float64Array {
  const base = gaussian(values, radius)
  // Averaging local maxima of the leftovers over the same radius cannot fall below any of them.
  const rest = values.map((v, i) => v - base[i]!)
  const highest = rest.map((_, i) => {
    let m = -Infinity
    for (let k = Math.max(0, i - radius); k <= Math.min(rest.length - 1, i + radius); k++) m = Math.max(m, rest[k]!)
    return m
  })
  const cover = gaussian(highest, radius)
  return base.map((v, i) => v + cover[i]!)
}

/** Eye-level path along the section, or its stretch around the worst point that lies inside the area. */
export function createWalkPath(
  samples: TrackSample[], section: Section, area: Bounds, heightAt: HeightAt,
): WalkPath | null {
  const peak = samples[section.peak]!
  const usable = (i: number) => samples[i]!.segment === peak.segment && inside(area, samples[i]!)
  let first = section.peak
  let last = section.peak
  while (first > section.start && usable(first - 1)) first--
  while (last < section.end && usable(last + 1)) last++
  const startDist = samples[first]!.dist
  const span = samples[last]!.dist - startDist
  if (!(span > 0)) return null

  const count = Math.max(2, Math.round(span / STEP) + 1)
  let xs = new Float64Array(count)
  let ys = new Float64Array(count)
  const fallback = new Float64Array(count)
  const owner = new Uint32Array(count)
  let i = first
  for (let k = 0; k < count; k++) {
    const d = startDist + (span * k) / (count - 1)
    while (i < last - 1 && samples[i + 1]!.dist < d) i++
    const a = samples[i]!
    const b = samples[i + 1]!
    const t = Math.min(1, Math.max(0, (d - a.dist) / (b.dist - a.dist || 1)))
    xs[k] = a.x + (b.x - a.x) * t
    ys[k] = a.y + (b.y - a.y) * t
    owner[k] = i
    fallback[k] = a.ele + (b.ele - a.ele) * t
  }
  xs = gaussian(xs, 8) as typeof xs
  ys = gaussian(ys, 8) as typeof ys
  const ground = xs.map((x, k) => {
    const h = heightAt(x, ys[k]!)
    return Number.isNaN(h) ? fallback[k]! : h
  })
  const eyes = smoothAbove(ground, 8)

  // Both look ahead, then are smoothed. Heading is an unwrapped angle.
  const headings = new Float64Array(count)
  const pitches = new Float64Array(count)
  for (let k = 0; k < count; k++) {
    const a = Math.max(0, Math.min(k, count - 1 - HEADING_REACH))
    const b = Math.min(count - 1, a + HEADING_REACH)
    const angle = Math.atan2(xs[b]! - xs[a]!, ys[b]! - ys[a]!)
    pitches[k] = Math.atan2(eyes[b]! - eyes[a]!, b - a) * 0.75
    const before = k ? headings[k - 1]! : angle
    headings[k] = before + Math.atan2(Math.sin(angle - before), Math.cos(angle - before))
  }
  const smoothHeadings = gaussian(headings, 12)
  const smoothPitches = gaussian(pitches, 12)

  const total = section.length || span
  const from = (startDist - section.startDist) / total
  const to = Math.min(1, from + span / total)
  return {
    from, to, length: total,
    points: Array.from(xs, (x, k) => ({ x, y: ys[k]!, sample: owner[k]! })),
    at(ratio) {
      const p = Math.min(1, Math.max(0, (ratio - from) / (to - from || 1))) * (count - 1)
      const a = Math.min(Math.floor(p), count - 2)
      const mix = (v: Float64Array) => v[a]! + (v[a + 1]! - v[a]!) * (p - a)
      return { x: mix(xs), y: mix(ys), eye: mix(eyes) + EYE_HEIGHT, heading: mix(smoothHeadings), pitch: mix(smoothPitches) }
    },
  }
}

/** Coloured band lying on the ground, wider where the level is higher. */
export function createPathBand(path: WalkPath, levels: Uint8Array, heightAt: HeightAt) {
  const positions: number[] = []
  const colors: number[] = []
  const color = new Color()
  const { points } = path
  // Left and right edge at point k; the direction comes from its neighbours so quads join up.
  const edges = (k: number, half: number) => {
    const a = points[Math.max(0, k - 1)]!
    const b = points[Math.min(points.length - 1, k + 1)]!
    const length = Math.hypot(b.x - a.x, b.y - a.y) || 1
    const nx = (-(b.y - a.y) / length) * half
    const ny = ((b.x - a.x) / length) * half
    const p = points[k]!
    return [1, -1].map((side) => {
      const x = p.x + nx * side
      const y = p.y + ny * side
      return [x, heightAt(x, y) + 0.08, -y]
    }) as [number[], number[]]
  }
  for (let k = 0; k < points.length - 1; k++) {
    const { sample } = points[k]!
    const level = Math.min(levels[sample] ?? 0, levels[sample + 1] ?? 0) as Level
    const half = 0.16 * LEVEL_WIDTH[level]
    const [l0, r0] = edges(k, half)
    const [l1, r1] = edges(k + 1, half)
    const quad = [l0, r0, l1, l1, r0, r1].flat()
    if (!quad.every(Number.isFinite)) continue
    positions.push(...quad)
    color.set(LEVEL_COLORS[level])
    for (let v = 0; v < 6; v++) colors.push(color.r, color.g, color.b)
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3))
  geometry.setAttribute('color', new BufferAttribute(new Float32Array(colors), 3))
  const material = new MeshBasicMaterial({
    vertexColors: true, transparent: true, opacity: 0.85, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -40,
  })
  const object = new Mesh(geometry, material)
  return {
    object,
    dispose() {
      object.removeFromParent()
      geometry.dispose()
      material.dispose()
    },
  }
}

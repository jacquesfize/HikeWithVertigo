import type { HeightGrid } from '@/core/types'

export interface ContourLine {
  ele: number
  /** Every fifth line, drawn stronger. */
  major: boolean
  /** Coordinates normalised to 0-1, y down (0 = north): x0, y0, x1, y1, ... */
  points: Float32Array
}

/**
 * Corner bits: 1 north-west, 2 north-east, 4 south-east, 8 south-west.
 * Sides: 0 north, 1 east, 2 south, 3 west. Saddles (5, 10) are handled apart.
 */
const CASES: number[][] = [
  [], [3, 0], [0, 1], [3, 1], [1, 2], [], [0, 2], [3, 2],
  [2, 3], [2, 0], [], [2, 1], [1, 3], [1, 0], [0, 3], [],
]

/** Contour lines by marching squares, joined into polylines. Cells with unknown heights are skipped. */
export function contourLines(grid: HeightGrid, interval: number): ContourLine[] {
  const { width: w, height: h, data } = grid
  if (!(interval > 0) || w < 2 || h < 2) return []

  // For each line height: pairs of crossed grid edges. An edge is 2 * cell for the
  // side going east from that cell, 2 * cell + 1 for the one going south.
  const byStep = new Map<number, number[]>()
  for (let r = 0; r < h - 1; r++) {
    for (let c = 0; c < w - 1; c++) {
      const i = r * w + c
      const nw = data[i]!
      const ne = data[i + 1]!
      const sw = data[i + w]!
      const se = data[i + w + 1]!
      const low = Math.min(nw, ne, se, sw)
      const high = Math.max(nw, ne, se, sw)
      if (!Number.isFinite(low) || !Number.isFinite(high)) continue
      const sides = [2 * i, 2 * (i + 1) + 1, 2 * (i + w), 2 * i + 1]
      for (let step = Math.floor(low / interval) + 1; step * interval <= high; step++) {
        const ele = step * interval
        const bits = (nw >= ele ? 1 : 0) | (ne >= ele ? 2 : 0) | (se >= ele ? 4 : 0) | (sw >= ele ? 8 : 0)
        let pairs = CASES[bits]!
        if (bits === 5 || bits === 10) {
          const centreHigh = (nw + ne + se + sw) / 4 >= ele
          pairs = (bits === 5) === centreHigh ? [0, 1, 2, 3] : [3, 0, 1, 2]
        }
        let list = byStep.get(step)
        if (!list) byStep.set(step, (list = []))
        for (const side of pairs) list.push(sides[side]!)
      }
    }
  }

  const lines: ContourLine[] = []
  for (const step of [...byStep.keys()].sort((a, b) => a - b)) {
    const ele = step * interval
    const point = (edge: number): [number, number] => {
      const i = edge >> 1
      const south = edge & 1
      const a = data[i]!
      const t = (ele - a) / (data[i + (south ? w : 1)]! - a)
      return [((i % w) + 0.5 + (south ? 0 : t)) / w, (Math.floor(i / w) + 0.5 + (south ? t : 0)) / h]
    }
    for (const { edges, closed } of join(byStep.get(step)!)) {
      const points = smooth(edges.map(point), closed)
      lines.push({ ele, major: step % 5 === 0, points: new Float32Array(points.flat()) })
    }
  }
  return lines
}

/** Chains edge pairs that share an edge. Each edge belongs to two pairs at most. */
function join(pairs: number[]): { edges: number[]; closed: boolean }[] {
  const touching = new Map<number, number[]>()
  for (let k = 0; k < pairs.length; k++) {
    const list = touching.get(pairs[k]!)
    if (list) list.push(k >> 1)
    else touching.set(pairs[k]!, [k >> 1])
  }
  const used = new Uint8Array(pairs.length / 2)
  const follow = (edge: number): number[] => {
    const out: number[] = []
    for (;;) {
      const pair = touching.get(edge)!.find((p) => !used[p])
      if (pair === undefined) return out
      used[pair] = 1
      edge = pairs[2 * pair] === edge ? pairs[2 * pair + 1]! : pairs[2 * pair]!
      out.push(edge)
    }
  }
  const chains: { edges: number[]; closed: boolean }[] = []
  for (let p = 0; p < used.length; p++) {
    if (used[p]) continue
    used[p] = 1
    const a = pairs[2 * p]!
    const b = pairs[2 * p + 1]!
    const forward = follow(b)
    const closed = forward[forward.length - 1] === a
    chains.push({ edges: closed ? [a, b, ...forward] : [...follow(a).reverse(), a, b, ...forward], closed })
  }
  return chains
}

/** One round of corner cutting. */
function smooth(points: [number, number][], closed: boolean): [number, number][] {
  if (points.length < 3) return points
  const out: [number, number][] = closed ? [] : [points[0]!]
  for (let i = 0; i < points.length - 1; i++) {
    const [ax, ay] = points[i]!
    const [bx, by] = points[i + 1]!
    out.push([ax * 0.75 + bx * 0.25, ay * 0.75 + by * 0.25], [ax * 0.25 + bx * 0.75, ay * 0.25 + by * 0.75])
  }
  out.push(closed ? out[0]! : points[points.length - 1]!)
  return out
}

import type { TrackSample } from '@/core/types'

/** Round axis values covering a range, about `count` of them. */
export function ticks(min: number, max: number, count: number): number[] {
  if (!(max > min)) return [min]
  const raw = (max - min) / Math.max(1, count)
  const power = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 5, 10].map((m) => m * power).find((s) => s >= raw)!
  const list: number[] = []
  for (let i = Math.ceil(min / step - 1e-9); i * step <= max + step * 1e-6; i++) list.push(i * step + 0) // + 0 turns -0 into 0
  return list
}

/** Index of the sample closest to a distance; samples are sorted by distance. */
export function nearestSample(samples: TrackSample[], dist: number): number {
  let low = 0
  let high = samples.length - 1
  while (low < high) {
    const mid = (low + high) >> 1
    if (samples[mid]!.dist < dist) low = mid + 1
    else high = mid
  }
  return low > 0 && dist - samples[low - 1]!.dist < samples[low]!.dist - dist ? low - 1 : low
}

export interface Run { from: number; to: number; level: number }

/** Stretches of equal level inside a section. A step between two samples takes the harder one. */
export function levelRuns(levels: Uint8Array, start: number, end: number): Run[] {
  const runs: Run[] = []
  for (let i = start; i < end; i++) {
    const level = Math.max(levels[i]!, levels[i + 1]!)
    const last = runs.at(-1)
    if (last?.level === level) last.to = i + 1
    else runs.push({ from: i, to: i + 1, level })
  }
  return runs
}

export interface Scales { x(dist: number): number; y(ele: number): number }

/** SVG path along samples, lifted between two GPX segments; `base` closes it as an area. */
export function linePath(samples: TrackSample[], from: number, to: number, { x, y }: Scales, base?: number): string {
  let path = ''
  let first = -1
  const close = (last: number) => {
    if (base !== undefined && first >= 0) path += `L${x(samples[last]!.dist).toFixed(1)} ${base}L${x(samples[first]!.dist).toFixed(1)} ${base}Z`
  }
  for (let i = from; i <= to; i++) {
    const s = samples[i]!
    if (!Number.isFinite(s.ele)) continue
    const jump = first < 0 || samples[i - 1]?.segment !== s.segment
    if (jump) {
      if (first >= 0) close(i - 1)
      first = i
    }
    path += `${jump ? 'M' : 'L'}${x(s.dist).toFixed(1)} ${y(s.ele).toFixed(1)}`
  }
  close(to)
  return path
}

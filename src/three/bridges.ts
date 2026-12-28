import { ANALYSIS } from '@/core/config'
import type { EquipmentStretch } from '@/core/equipment'
import type { TrackSample } from '@/core/types'
import { headingAt } from './camera'
import type { HeightAt } from './terrain'

/** The trail and the bridge may be this far apart sideways, metres. */
const REACH = 5
/** Then the trail comes back to the ground over this distance, without a sudden step. */
const FADE = 4

/** Straight deck between two banks. */
export interface Span {
  x: number
  y: number
  heading: { x: number; y: number }
  /** Half its length, metres. */
  half: number
  /** Known height of both banks, used when a view has not loaded them. */
  banks: [number, number]
}

export const isBridge = (kind: string) => kind === 'bridge' || kind === 'road-bridge'

export function bridgeSpan(samples: TrackSample[], { start, end }: Pick<EquipmentStretch, 'start' | 'end'>): Span {
  const a = samples[start]!
  const b = samples[end]!
  const length = Math.hypot(b.x - a.x, b.y - a.y)
  const bank = (i: number, step: number) => (samples[i + step]?.segment === samples[i]!.segment ? samples[i + step]! : samples[i]!).ele
  return {
    x: (a.x + b.x) / 2, y: (a.y + b.y) / 2,
    heading: length > 1 ? { x: (b.x - a.x) / length, y: (b.y - a.y) / length } : headingAt(samples, start, 1),
    // The bank lies somewhere before the next sample: stopping short would land in the gap
    half: length / 2 + ANALYSIS.step,
    banks: [bank(start, -1), bank(end, 1)],
  }
}

/**
 * Ground on which the trail is drawn. The terrain has no bridges, only the gap under them:
 * there, the trail goes straight from one bank to the other.
 */
export function overBridges(ground: HeightAt, spans: Span[]): HeightAt {
  const decks = spans.flatMap((s) => {
    const [from, to] = [-s.half, s.half].map((d, i) => {
      const h = ground(s.x + s.heading.x * d, s.y + s.heading.y * d)
      return Number.isNaN(h) ? s.banks[i]! : h
    }) as [number, number]
    return Number.isNaN(from + to) ? [] : [{ ...s, from, to }]
  })
  if (!decks.length) return ground
  return (x, y) => {
    let height = ground(x, y)
    for (const { x: cx, y: cy, heading: h, half, from, to } of decks) {
      const along = (x - cx) * h.x + (y - cy) * h.y
      const across = Math.abs((y - cy) * h.x - (x - cx) * h.y)
      if (Math.abs(along) > half || across > REACH + FADE) continue
      const deck = from + ((to - from) * (along + half)) / (2 * half)
      // A bump of the terrain must not hide the trail
      const share = Math.min(1, (REACH + FADE - across) / FADE)
      height = Number.isNaN(height) ? deck : height + Math.max(0, deck - height) * share
    }
    return height
  }
}

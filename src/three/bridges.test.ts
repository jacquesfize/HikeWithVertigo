import { describe, expect, it } from 'vitest'
import { north } from '@/core/testing'
import { bridgeSpan, overBridges } from './bridges'

describe('overBridges', () => {
  const samples = north()
  /** A gully 20 m deep between y = 100 and 130, on a gentle slope. */
  const gully = (_: number, y: number) => y * 0.1 - (y > 100 && y < 130 ? 20 : 0)

  it('carries the trail straight from bank to bank', () => {
    const surface = overBridges(gully, [bridgeSpan(samples, { start: 11, end: 12 })])
    for (const y of [90, 101, 115, 125, 129, 200]) expect(surface(0, y)).toBeCloseTo(y * 0.1)
  })
  it('still reaches a bank that is not loaded', () => {
    const known = samples.map((s) => ({ ...s, ele: 40 }))
    const surface = overBridges((_, y) => (y > 120 ? NaN : 40 - (y > 100 ? 20 : 0)), [bridgeSpan(known, { start: 11, end: 12 })])
    for (const y of [101, 115, 129]) expect(surface(0, y)).toBeCloseTo(40)
  })
  it('leaves the ground beside the bridge alone', () => {
    const surface = overBridges(gully, [bridgeSpan(samples, { start: 11, end: 12 })])
    expect(surface(20, 115)).toBeCloseTo(-8.5)
  })
  it('gives a tiny bridge a visible length along the trail', () => {
    expect(bridgeSpan(samples, { start: 5, end: 5 })).toEqual({ x: 0, y: 50, heading: { x: 0, y: 1 }, half: 10, banks: [0, 0] })
  })
})

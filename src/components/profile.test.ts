import { describe, expect, it } from 'vitest'
import { fixtureTrek } from '@/dev/fixture'
import { levelRuns, linePath, nearestSample, PIN, pinAt, ticks } from './profile'
import { strengthKey } from './strength'

const { samples } = fixtureTrek().trek
const scales = { x: (d: number) => d, y: (e: number) => e }

describe('profile', () => {
  it('picks round axis values inside the range', () => {
    expect(ticks(1434, 2062, 4)).toEqual([1600, 1800, 2000])
    expect(ticks(0, 3, 6)).toEqual([0, 0.5, 1, 1.5, 2, 2.5, 3])
    expect(ticks(5, 5, 4)).toEqual([5])
  })

  it('finds the closest sample, also past both ends', () => {
    expect(nearestSample(samples, -50)).toBe(0)
    expect(nearestSample(samples, 1234)).toBe(123)
    expect(nearestSample(samples, 1236)).toBe(124)
    expect(nearestSample(samples, 99999)).toBe(300)
  })

  it('splits a section where its level changes', () => {
    expect(levelRuns(Uint8Array.of(0, 1, 1, 4, 1, 1), 1, 5)).toEqual([
      { from: 1, to: 2, level: 1 }, { from: 2, to: 4, level: 4 }, { from: 4, to: 5, level: 1 },
    ])
  })

  it('never joins two segments', () => {
    const split = samples.map((s, i) => ({ ...s, segment: i < 100 ? 0 : 1 }))
    expect(linePath(split, 0, 300, scales).match(/M/g)).toHaveLength(2)
    expect(linePath(split, 0, 300, scales, 0).match(/Z/g)).toHaveLength(2)
  })
})

describe('pinAt', () => {
  const room = { top: 24, bottom: 104 }
  const at = (ele: (i: number) => number) => pinAt(samples.map((s, i) => ({ ...s, ele: ele(i) })), 150, { x: (d) => d / 5, y: (e) => e }, room)!

  it('stands above the curve and touches it', () => {
    const pin = at(() => 90)
    expect(pin.top + PIN).toBeLessThan(90)
    expect(pin.path).toContain('L300.0 90.0')
  })

  it('hangs below near the top, clear of the section numbers', () => {
    const pin = at(() => 30)
    expect(pin.top).toBeGreaterThan(30)
    expect(pin.top + PIN).toBeLessThanOrEqual(room.bottom)
    expect(pin.path).toContain('L300.0 30.0')
  })

  it('moves away from a slope until the box clears the curve', () => {
    const slope = (i: number) => 80 - (i - 150) * 2
    expect(at(slope).top + PIN).toBeLessThan(slope(154))
  })

  it('skips a point without height', () => {
    expect(at(() => NaN)).toBeNull()
  })
})

describe('strengthKey', () => {
  it('puts weights into words', () => {
    expect([0, 0.05, 0.4, 0.8, 1].map(strengthKey)).toEqual(['none', 'little', 'some', 'much', 'extreme'])
  })
})

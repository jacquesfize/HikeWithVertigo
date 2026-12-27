import { describe, expect, it } from 'vitest'
import type { HeightGrid } from '@/core/types'
import { contourLines } from './contours'

const SIZE = 41
function grid(height: (x: number, y: number) => number): HeightGrid {
  const data = new Float32Array(SIZE * SIZE)
  for (let r = 0; r < SIZE; r++) for (let c = 0; c < SIZE; c++) data[r * SIZE + c] = height((c + 0.5) / SIZE, (r + 0.5) / SIZE)
  return { bounds: { minX: 0, minY: 0, maxX: 410, maxY: 410 }, width: SIZE, height: SIZE, data, source: 'ign' }
}
/** 100 m high in the middle, 0 at a radius of 0.4. */
const cone = (x: number, y: number) => 100 - 250 * Math.hypot(x - 0.5, y - 0.5)

describe('contourLines', () => {
  it('finds nothing on flat ground, even exactly on a line height', () => {
    expect(contourLines(grid(() => 100), 10)).toEqual([])
    expect(contourLines(grid(() => 103), 10)).toEqual([])
  })

  it('draws one closed circle per height on a cone', () => {
    const lines = contourLines(grid(cone), 20).filter((l) => l.ele > 0 && l.ele < 100)
    expect(lines.map((l) => l.ele)).toEqual([20, 40, 60, 80])
    for (const { ele, points } of lines) {
      expect(points[0]).toBeCloseTo(points[points.length - 2]!, 5)
      expect(points[1]).toBeCloseTo(points[points.length - 1]!, 5)
      for (let i = 0; i < points.length; i += 2) {
        expect(Math.abs(Math.hypot(points[i]! - 0.5, points[i + 1]! - 0.5) - (100 - ele) / 250)).toBeLessThan(0.01)
      }
    }
  })

  it('marks every fifth line as major', () => {
    const lines = contourLines(grid(cone), 10).filter((l) => l.ele > 0 && l.ele < 100)
    expect(lines.filter((l) => l.major).map((l) => l.ele)).toEqual([50])
  })

  it('puts north at the top and joins open lines', () => {
    const lines = contourLines(grid((_, y) => (1 - y) * 100), 25)
    expect(lines.map((l) => l.ele)).toEqual([25, 50, 75])
    expect(lines[2]!.points[1]).toBeCloseTo(0.25, 5)
    expect(lines[2]!.points.filter((_, i) => i % 2 === 0).length).toBeGreaterThan(SIZE)
  })

  it('separates the two hills of a saddle', () => {
    const lines = contourLines(grid((x, y) => 50 + 400 * (x - 0.5) * (y - 0.5) + 1), 50).filter((l) => l.ele === 50)
    expect(lines).toHaveLength(2)
  })

  it('skips unknown heights without producing NaN', () => {
    const lines = contourLines(grid((x, y) => (x > 0.5 ? NaN : cone(x, y))), 20)
    expect(lines.length).toBeGreaterThan(0)
    for (const l of lines) for (const v of l.points) expect(v >= 0 && v <= 1).toBe(true)
    expect(contourLines(grid(() => NaN), 20)).toEqual([])
  })
})

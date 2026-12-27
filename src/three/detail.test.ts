import { PerspectiveCamera, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import type { HeightGrid } from '@/core/types'
import { blendEdges, detailBounds, lookPoint, stillFits } from './detail'

const area = { minX: -5000, minY: -5000, maxX: 5000, maxY: 5000 }

describe('detail square', () => {
  it('follows the ground at the centre of the screen, not a target hidden below it', () => {
    const camera = new PerspectiveCamera(40, 1.3)
    camera.position.set(0, 1000, 1000)
    // Ground at 500 m while the target is at 0
    const look = lookPoint(camera, new Vector3(0, 0, 0), () => 500)
    expect(look.y).toBeCloseTo(-500, -1.5)
    expect(look.distance).toBeCloseTo(707, -1.5)
  })
  it('stays inside the overview and gets smaller when zooming in', () => {
    const far = detailBounds({ x: 4900, y: 0, distance: 2000 }, 1.3, area)
    expect(far.maxX).toBe(5000)
    expect(far.maxX - far.minX).toBeCloseTo(3120)
    const near = detailBounds({ x: 0, y: 0, distance: 300 }, 1.3, area)
    expect(near.maxX - near.minX).toBeLessThan(500)
  })
  it('reloads for real moves only', () => {
    const at = (x: number, distance: number) => detailBounds({ x, y: 0, distance }, 1, area)
    expect(stillFits(at(0, 1000), at(100, 1100))).toBe(true)
    expect(stillFits(at(0, 1000), at(600, 1000))).toBe(false)
    expect(stillFits(at(0, 1000), at(0, 400))).toBe(false)
  })
  it('meets the coarse terrain at its border and keeps its own heights inside', () => {
    const n = 50
    const data = new Float32Array(n * n).fill(120)
    data[5 * n + 0] = NaN
    const grid: HeightGrid = { bounds: { minX: 0, minY: 0, maxX: 100, maxY: 100 }, width: n, height: n, data, source: 'ign' }
    const out = blendEdges(grid, () => 100).data
    for (let i = 0; i < n; i++) for (const k of [i, i * n, (n - 1) * n + i, i * n + n - 1]) expect(out[k]).toBe(100)
    expect(out[25 * n + 25]).toBe(120)
  })
})

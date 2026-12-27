import { Vector3, type PerspectiveCamera } from 'three'
import type { Bounds, HeightGrid } from '@/core/types'
import type { HeightAt } from './terrain'

/** Sharp square laid over the overview map around the place being looked at. */

/** Smallest half side, metres: below this the map services have nothing finer. */
const MIN_HALF = 120
/** Share of the side over which the patch melts into the terrain around it. */
const EDGE = 0.08

export interface Look { x: number; y: number; distance: number }

/** Ground seen at the centre of the screen. */
export function lookPoint(camera: PerspectiveCamera, target: Vector3, heightAt: HeightAt): Look {
  const ray = target.clone().sub(camera.position)
  const reach = ray.length()
  ray.normalize()
  const p = new Vector3()
  const steps = 240
  for (let k = 1; k <= steps; k++) {
    const distance = (reach * 2 * k) / steps
    p.copy(camera.position).addScaledVector(ray, distance)
    if (heightAt(p.x, -p.z) >= p.y) return { x: p.x, y: -p.z, distance }
  }
  return { x: target.x, y: -target.z, distance: reach }
}

/** Metres of ground behind one screen pixel at the centre. */
export const screenResolution = (camera: PerspectiveCamera, distance: number, pixels: number) =>
  (2 * distance * Math.tan((camera.fov * Math.PI) / 360)) / pixels

/** Square to load for a view, kept inside the overview. */
export function detailBounds(look: Look, aspect: number, area: Bounds): Bounds {
  const half = Math.max(MIN_HALF, 0.6 * look.distance * Math.max(1, aspect))
  const range = (centre: number, min: number, max: number): [number, number] => {
    if (max - min <= 2 * half) return [min, max]
    const start = Math.min(Math.max(centre - half, min), max - 2 * half)
    return [start, start + 2 * half]
  }
  const [minX, maxX] = range(look.x, area.minX, area.maxX)
  const [minY, maxY] = range(look.y, area.minY, area.maxY)
  return { minX, maxX, minY, maxY }
}

/** True when a loaded square still serves the wanted one, so small moves load nothing. */
export function stillFits(have: Bounds, want: Bounds): boolean {
  const w = have.maxX - have.minX
  const h = have.maxY - have.minY
  const scale = Math.max(want.maxX - want.minX, want.maxY - want.minY) / Math.max(w, h)
  if (scale < 0.6 || scale > 1.5) return false
  const dx = Math.abs(want.minX + want.maxX - have.minX - have.maxX) / 2
  const dy = Math.abs(want.minY + want.maxY - have.minY - have.maxY) / 2
  return dx <= w * 0.2 && dy <= h * 0.2
}

/** Brings the heights along the border to those of the coarse terrain, leaving no step or gap. */
export function blendEdges(grid: HeightGrid, around: HeightAt): HeightGrid {
  const { bounds: b, width: w, height: h } = grid
  const margin = Math.max(2, Math.min(w, h) * EDGE)
  const data = grid.data.map((v, i) => {
    const c = i % w
    const r = Math.floor(i / w)
    const t = Math.min(1, Math.min(c, r, w - 1 - c, h - 1 - r) / margin)
    if (t === 1) return v
    const outer = around(b.minX + ((c + 0.5) / w) * (b.maxX - b.minX), b.maxY - ((r + 0.5) / h) * (b.maxY - b.minY))
    if (Number.isNaN(outer)) return v
    return Number.isNaN(v) ? outer : outer + (v - outer) * t * t * (3 - 2 * t)
  })
  return { ...grid, data }
}

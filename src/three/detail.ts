import { Vector3, type PerspectiveCamera } from 'three'
import { cropBounds, longestSide, padBounds } from '@/core/geo'
import type { Bounds, HeightGrid, LonLat, MapLayer } from '@/core/types'
import { elevation } from '@/services/terrain'
import { loadMapImage } from '@/services/tiles'
import type { Area } from './areas'
import { createJobs } from './jobs'
import type { Stage } from './stage'
import { createTerrain, type HeightAt, type Terrain } from './terrain'

/** Sharp square laid over the overview map around the place being looked at. */

/** Cells per side. */
const SIDE = matchMedia('(pointer: coarse)').matches ? 260 : 420
/** Wait once the camera rests, ms. */
const DELAY = 350
/** Smallest half side, metres: with SIDE it gives cells of 0.57 m, about the finest the LiDAR holds. */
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
  return cropBounds(area, look, 2 * half)
}

/** True when a loaded square still serves the wanted one, so small moves load nothing. */
export function stillFits(have: Bounds, want: Bounds): boolean {
  const w = have.maxX - have.minX
  const h = have.maxY - have.minY
  const scale = longestSide(want) / longestSide(have)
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

/** The overview map the square is laid over. */
export interface DetailBase {
  terrain: Terrain
  origin: LonLat
  layer: MapLayer
  /** Metres per pixel of its image. */
  resolution: number
  /** Area around the selected section: a hike saved for offline use holds exactly this one up close. */
  saved: Area | null
}

/** Loads and shows the square. `getBase` answers null while the overview is not ready. */
export function createDetail(
  stage: Stage, target: Vector3, coarse: HeightAt, getBase: () => DetailBase | null, onLoad: (cell: number) => void,
  contours: { value: number },
) {
  const { scene, camera } = stage
  // Silent: the coarse map stays usable meanwhile, and stays if loading fails
  const jobs = createJobs(() => {})
  let shown: { terrain: Terrain; base: Terrain } | null = null
  /** Square being loaded. */
  let pending: Bounds | null = null
  let timer = 0

  /** Sharp ground where it is loaded, coarse elsewhere. */
  const heightAt: HeightAt = (x, y) => {
    const fine = shown?.terrain.heightAt(x, y) ?? NaN
    return Number.isNaN(fine) ? coarse(x, y) : fine
  }

  /** Loads a square when the overview is too blurry at the place being looked at. */
  function load() {
    const overview = getBase()
    if (!overview) return
    const { terrain: base, resolution, saved } = overview
    const look = lookPoint(camera, target, heightAt)
    const pixels = stage.size.height * stage.renderer.getPixelRatio()
    if (screenResolution(camera, look.distance, pixels) > resolution * 0.7) return
    const bounds = detailBounds(look, camera.aspect, base.bounds)
    const known = pending ?? shown?.terrain.bounds
    if (known && stillFits(known, bounds)) return
    const inSaved = saved && look.x > saved.bounds.minX && look.x < saved.bounds.maxX && look.y > saved.bounds.minY && look.y < saved.bounds.maxY
    open({ bounds, cell: longestSide(bounds) / SIDE }, overview, () => {
      if (!inSaved || (shown && stillFits(shown.terrain.bounds, saved.bounds))) return
      open(saved, overview, () => {})
    })
  }

  function open({ bounds, cell }: Area, { terrain: base, origin, layer }: DetailBase, onError: () => void) {
    pending = bounds
    void jobs.run('detail', async (signal) => {
      const [grid, image] = await Promise.all([
        elevation.grid(bounds, origin, cell, signal),
        loadMapImage(layer, bounds, origin, signal, true),
      ])
      if (signal.aborted) return
      // Without network only part of the square may be saved: holes would replace a complete map
      if (grid.data.some(Number.isNaN)) throw new Error('Incomplete terrain')
      pending = null
      shown?.terrain.dispose()
      // Never cut, but the same shader as the overview: a different one would be recompiled each time
      const terrain = createTerrain(blendEdges(grid, coarse), { cuttable: true, contours })
      shown = { terrain, base }
      terrain.setImage(image, stage.maxAnisotropy)
      // Cell centres stop half a cell short of the bounds: overlap slightly rather than leave a gap
      base.setHole(padBounds(bounds, -1.5 * cell))
      scene.add(terrain.object)
      onLoad(cell)
    }, () => {
      pending = null
      onError()
    })
  }

  return {
    heightAt,
    /** Call on every frame: checks once the camera has come to rest. */
    schedule() {
      clearTimeout(timer)
      timer = window.setTimeout(load, DELAY)
    },
    /** Back to the overview alone. Call before disposing it. True if a square was shown or loading. */
    drop(): boolean {
      const active = !!(shown || pending)
      clearTimeout(timer)
      jobs.cancelAll()
      pending = null
      shown?.base.setHole(null)
      shown?.terrain.dispose()
      shown = null
      return active
    },
  }
}

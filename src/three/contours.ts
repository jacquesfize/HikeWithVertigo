import { CanvasTexture, Sprite, SpriteMaterial, SRGBColorSpace, Vector3, type PerspectiveCamera } from 'three'
import { isClear, toWorld } from './camera'
import type { Stage } from './stage'
import { CONTOUR_STEP, type HeightAt } from './terrain'

/** Altitudes written along the contour lines, as on a paper map. */

/** Distance between two altitudes on screen, and between two of the same line, CSS pixels. */
const APART = 105
const SAME_APART = 260
/** Room kept between an altitude and the trail. */
const TRAIL_AIR = 24
/** Lines closer than this on screen are too tight for an altitude to clearly belong to one. */
const TIGHT = 15
/** From this distance between thin lines on screen, they get an altitude too. */
const ROOMY = 34
/** Half the length of a label: its line must be nearly straight over it. */
const HALF = 17
/** Wait once the camera rests, ms. */
const DELAY = 200
const HEIGHT = 16

export interface ContourSpot { position: Vector3; /** Metres. */ level: number; /** Where the line goes. */ along: Vector3 }
interface Screen { width: number; height: number }

function project(p: Vector3, camera: PerspectiveCamera, size: Screen) {
  const v = p.clone().project(camera)
  return { x: ((v.x + 1) / 2) * size.width, y: ((1 - v.y) / 2) * size.height, seen: Math.abs(v.x) < 1 && Math.abs(v.y) < 1 && Math.abs(v.z) < 1 }
}

/** First ground met by a ray, refined between the last two steps. */
function hit(from: Vector3, ray: Vector3, reach: number, heightAt: HeightAt): Vector3 | null {
  const p = new Vector3()
  const above = (d: number) => {
    p.copy(from).addScaledVector(ray, d)
    return p.y - heightAt(p.x, -p.z)
  }
  const steps = 200
  for (let k = 1; k <= steps; k++) {
    if (!(above((reach * k) / steps) <= 0)) continue
    let [near, far] = [(reach * (k - 1)) / steps, (reach * k) / steps]
    for (let i = 0; i < 8; i++) {
      const middle = (near + far) / 2
      if (above(middle) <= 0) far = middle
      else near = middle
    }
    above(far)
    return p
  }
  return null
}

/**
 * Looks for places spread over the screen where a line is nearly straight and has room around it.
 * Zooming in spreads the lines, so more of them get their altitude: every 50 m from afar, every 10 m up close.
 */
export function findContourSpots(
  camera: PerspectiveCamera, size: Screen, reach: number, heightAt: HeightAt, trail: { x: number; y: number }[],
): ContourSpot[] {
  camera.updateMatrixWorld()
  const found: (ContourSpot & { x: number; y: number })[] = []
  const screen = (x: number, y: number) => project(toWorld(x, y, heightAt(x, y)), camera, size)
  const gap = APART * 0.6
  for (let sy = gap / 2; sy < size.height; sy += gap) {
    for (let sx = gap / 2; sx < size.width; sx += gap) {
      const ray = new Vector3((sx / size.width) * 2 - 1, 1 - (sy / size.height) * 2, 0.5).unproject(camera).sub(camera.position).normalize()
      const ground = hit(camera.position, ray, reach, heightAt)
      if (!ground) continue
      // About ten pixels of ground: finer bumps do not matter
      const d = (10 * 2 * camera.position.distanceTo(ground) * Math.tan((camera.fov * Math.PI) / 360)) / size.height
      const uphill = (x: number, y: number) => {
        const gx = (heightAt(x + d, y) - heightAt(x - d, y)) / (2 * d)
        const gy = (heightAt(x, y + d) - heightAt(x, y - d)) / (2 * d)
        return { gx, gy, slope: Math.hypot(gx, gy) }
      }
      /** Screen distance between two thin lines at a place. */
      const spacing = (x: number, y: number) => {
        const { gx, gy, slope } = uphill(x, y)
        const [a, b] = [screen(x, y), screen(x + (gx / slope) * d, y + (gy / slope) * d)]
        return (Math.hypot(b.x - a.x, b.y - a.y) * CONTOUR_STEP) / (slope * d)
      }
      let [x, y] = [ground.x, -ground.z]
      const step = CONTOUR_STEP * (spacing(x, y) >= ROOMY ? 1 : 5)
      const level = Math.round(heightAt(x, y) / step) * step
      for (let i = 0; i < 8; i++) {
        const { gx, gy, slope } = uphill(x, y)
        // Short moves: the slope changes on the way
        const move = Math.max(-4 * d, Math.min(4 * d, (level - heightAt(x, y)) / slope))
        x += (gx / slope) * move
        y += (gy / slope) * move
      }
      const { gx, gy, slope } = uphill(x, y)
      const room = spacing(x, y)
      // Written so that unknown ground, NaN, is refused as well
      if (!(Math.abs(heightAt(x, y) - level) < 0.5) || !(room * (step / CONTOUR_STEP) >= TIGHT)) continue
      const position = toWorld(x, y, level)
      const at = project(position, camera, size)
      if (!at.seen) continue
      const [tx, ty] = [-gy / slope, gx / slope]
      const next = project(toWorld(x + tx * d, y + ty * d, level), camera, size)
      const pace = Math.hypot(next.x - at.x, next.y - at.y) / d
      const straight = [-1, 1].every((side) => {
        const far = (side * HALF) / pace
        return (Math.abs(heightAt(x + tx * far, y + ty * far) - level) / CONTOUR_STEP) * room < 5
      })
      if (!straight || !isClear({ target: position, position: camera.position }, heightAt)) continue
      if (found.some((f) => Math.hypot(f.x - at.x, f.y - at.y) < (f.level === level ? SAME_APART : APART))) continue
      if (trail.some((p) => Math.hypot(p.x - at.x, p.y - at.y) < TRAIL_AIR)) continue
      found.push({ position, level, along: toWorld(x + tx * d, y + ty * d, level), x: at.x, y: at.y })
    }
  }
  return found
}

function draw(level: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = 132
  canvas.height = 48
  const g = canvas.getContext('2d')!
  g.font = '700 34px "Overpass Variable", "Helvetica Neue", Arial, sans-serif'
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.lineJoin = 'round'
  g.lineWidth = 9
  g.strokeStyle = '#FFFFFF'
  g.strokeText(String(level), 66, 26)
  g.fillStyle = '#5A3218'
  g.fillText(String(level), 66, 26)
  return canvas
}

/** Part of the 3D scene rather than of the page, so that the exported image has them too. */
export function createContourLabels(stage: Stage, heightAt: HeightAt, getTrail: () => Vector3[], getReach: () => number) {
  const { camera, scene, size } = stage
  const textures = new Map<number, CanvasTexture>()
  let labels: { spot: ContourSpot; sprite: Sprite }[] = []
  let shown = false
  let timer = 0
  /** View the labels were placed for. */
  let placedFor = ''

  const view = () => [...camera.position.toArray(), ...camera.quaternion.toArray(), size.width, size.height, camera.view?.offsetY].join()

  function texture(level: number) {
    let t = textures.get(level)
    if (!t) {
      t = new CanvasTexture(draw(level))
      t.colorSpace = SRGBColorSpace
      textures.set(level, t)
    }
    return t
  }

  function clear() {
    for (const { sprite } of labels) {
      sprite.removeFromParent()
      sprite.material.dispose()
    }
    labels = []
  }

  function place() {
    clear()
    placedFor = view()
    const every = Math.max(1, Math.ceil(getTrail().length / 400))
    const trail = getTrail().filter((_, i) => i % every === 0).map((p) => project(p, camera, size))
    const spots = findContourSpots(camera, size, getReach(), heightAt, trail)
    const used = new Set(spots.map((s) => s.level))
    for (const [level, t] of textures) {
      if (used.has(level)) continue
      t.dispose()
      textures.delete(level)
    }
    labels = spots.map((spot) => {
      // Not hidden by the ground, which would cut a flat label in two: update() looks for mountains in front
      const sprite = new Sprite(new SpriteMaterial({ map: texture(spot.level), sizeAttenuation: false, depthTest: false, depthWrite: false, fog: false }))
      sprite.position.copy(spot.position)
      // Below equipment signs and pins
      sprite.renderOrder = 18
      scene.add(sprite)
      return { spot, sprite }
    })
    stage.invalidate()
  }

  return {
    show(on: boolean) {
      shown = on
      placedFor = ''
      clearTimeout(timer)
      if (!on) clear()
      stage.invalidate()
    },
    /** The ground changed: what is written may no longer lie on its line. */
    refresh() {
      placedFor = ''
      stage.invalidate()
    },
    /** Call on every frame: keeps labels along their line, and finds new places once the camera rests. */
    update() {
      if (!shown) return
      camera.updateMatrixWorld()
      const unit = (2 * Math.tan((camera.fov * Math.PI) / 360)) / size.height
      for (const { spot, sprite } of labels) {
        const a = project(spot.position, camera, size)
        const b = project(spot.along, camera, size)
        // Never upside down
        sprite.material.rotation = Math.atan(-(b.y - a.y) / (b.x - a.x || 1e-6))
        sprite.scale.set((HEIGHT * unit * 132) / 48, HEIGHT * unit, 1)
        sprite.visible = a.seen && isClear({ target: spot.position, position: camera.position }, heightAt)
      }
      // Placing them asks for a frame itself: without this check it would never stop
      if (view() === placedFor) return
      clearTimeout(timer)
      timer = window.setTimeout(place, DELAY)
    },
    /** Before the terrain goes away. */
    clear() {
      clearTimeout(timer)
      clear()
      placedFor = ''
    },
    dispose() {
      clearTimeout(timer)
      clear()
      for (const t of textures.values()) t.dispose()
      textures.clear()
    },
  }
}

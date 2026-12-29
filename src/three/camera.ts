import { Fog, Spherical, Vector3, type PerspectiveCamera } from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { longestSide } from '@/core/geo'
import type { Bounds, Section, TrackSample, TrekAnalysis } from '@/core/types'
import { MIST, prefersReducedMotion, type Stage } from './stage'
import type { HeightAt } from './terrain'

/** Local metres (x east, y north) to three.js (y up, z south). */
export const toWorld = (x: number, y: number, height: number) => new Vector3(x, height, -y)

export const inside = (b: Bounds, p: { x: number; y: number }) =>
  p.x >= b.minX && p.x <= b.maxX && p.y >= b.minY && p.y <= b.maxY

/** Walking direction around a sample, as a unit vector (x east, y north). */
export function headingAt(samples: TrackSample[], index: number, radius = 3): { x: number; y: number } {
  const segment = samples[index]!.segment
  let a = index
  let b = index
  while (a > 0 && index - a < radius && samples[a - 1]!.segment === segment) a--
  while (b < samples.length - 1 && b - index < radius && samples[b + 1]!.segment === segment) b++
  const dx = samples[b]!.x - samples[a]!.x
  const dy = samples[b]!.y - samples[a]!.y
  const length = Math.hypot(dx, dy)
  return length > 0.01 ? { x: dx / length, y: dy / length } : { x: 0, y: 1 }
}

/**
 * Unit vector from the path towards the drop, at the worst point of the section. A path may meet
 * a cliff at an angle, so the lowest ground is searched all over the exposed side.
 */
export function dropDirection(trek: TrekAnalysis, section: Section, heightAt: HeightAt): { x: number; y: number } {
  const heading = headingAt(trek.samples, section.peak)
  const m = trek.metrics[section.peak]
  const side = section.side !== 'both' ? section.side : m && m.dropLeft > m.dropRight ? 'left' : 'right'
  const normal = side === 'left' ? { x: -heading.y, y: heading.x } : { x: heading.y, y: -heading.x }
  const peak = trek.samples[section.peak]!
  let best = normal
  let lowest = Infinity
  for (let degrees = -75; degrees <= 75; degrees += 15) {
    const a = (degrees * Math.PI) / 180
    const d = { x: normal.x * Math.cos(a) - normal.y * Math.sin(a), y: normal.x * Math.sin(a) + normal.y * Math.cos(a) }
    const height = [15, 30, 45].reduce((sum, r) => sum + heightAt(peak.x + d.x * r, peak.y + d.y * r), 0) / 3
    // Between similar directions, prefer facing the path squarely. NaN never wins.
    const cost = height + Math.abs(degrees) * 0.08
    if (cost < lowest) {
      lowest = cost
      best = d
    }
  }
  return best
}

export interface View { target: Vector3; position: Vector3 }

export interface FramingOptions {
  /** Points that must be visible. */
  points: Vector3[]
  target: Vector3
  /** Horizontal direction from the target to the camera (x east, y north). */
  from: { x: number; y: number }
  /** Camera height angle, degrees. Raised when the terrain hides the target. */
  elevation: number
  minDistance: number
  heightAt: HeightAt
  /** Free space around the points, 1 = none. */
  margin?: number
  /** Share of the height not covered by panels. */
  free?: number
}

/** Smallest distance showing all points from a given side, with a clear line of sight. */
export function frameView(camera: PerspectiveCamera, o: FramingOptions): View {
  const tan = Math.tan((camera.fov * Math.PI) / 360) / (o.margin ?? 1.15)
  const tanV = tan * (o.free ?? 1)
  const tanH = tan * camera.aspect
  let view!: View
  for (let elevation = o.elevation; elevation <= 70; elevation += 6) {
    const e = (elevation * Math.PI) / 180
    const back = new Vector3(o.from.x * Math.cos(e), Math.sin(e), -o.from.y * Math.cos(e)).normalize()
    const right = new Vector3(0, 1, 0).cross(back).normalize()
    const up = back.clone().cross(right)
    let distance = o.minDistance
    const p = new Vector3()
    for (const point of o.points) {
      p.subVectors(point, o.target)
      const depth = p.dot(back)
      distance = Math.max(distance, depth + Math.abs(p.dot(right)) / tanH, depth + Math.abs(p.dot(up)) / tanV)
    }
    view = { target: o.target.clone(), position: o.target.clone().addScaledVector(back, distance) }
    if (isClear(view, o.heightAt)) break
  }
  return view
}

/** True when no ground stands between the camera and the target. */
export function isClear({ target, position }: View, heightAt: HeightAt): boolean {
  for (let k = 2; k <= 60; k++) {
    const t = k / 60
    const y = target.y + 2 + (position.y - target.y) * t
    if (heightAt(target.x + (position.x - target.x) * t, -(target.z + (position.z - target.z) * t)) > y) return false
  }
  return true
}

const smoothstep = (t: number) => t * t * t * (t * (t * 6 - 15) + 10)

/** Orbit camera kept above the ground, with calm moves between views. */
export function createOrbit(stage: Stage) {
  const { camera, canvas } = stage
  const controls = new OrbitControls(camera, canvas)
  controls.enableDamping = !prefersReducedMotion()
  controls.dampingFactor = 0.12
  controls.screenSpacePanning = false
  controls.maxPolarAngle = (86 * Math.PI) / 180
  const fog = new Fog(MIST, 1, 2)

  let heightAt: HeightAt = () => NaN
  let area: Bounds | null = null
  let extent = 1000
  let move: { from: Spherical; to: Spherical; a: Vector3; b: Vector3; t: number } | null = null
  let currentView: (() => View) | null = null

  function keepAboveGround() {
    if (area) {
      controls.target.x = Math.min(Math.max(controls.target.x, area.minX), area.maxX)
      controls.target.z = Math.min(Math.max(controls.target.z, -area.maxY), -area.minY)
    }
    // Closer views may come closer to the ground, even on a large map
    const clearance = Math.min(extent * 0.012, camera.position.distanceTo(controls.target) * 0.1)
    const floor = heightAt(camera.position.x, -camera.position.z) + Math.max(3, clearance)
    if (camera.position.y < floor) camera.position.y = floor
    camera.lookAt(controls.target)
    const distance = camera.position.distanceTo(controls.target)
    camera.near = Math.max(0.5, distance * 0.01)
    camera.far = distance + extent * 6
    camera.updateProjectionMatrix()
    fog.near = distance + extent * 0.2
    fog.far = distance + extent * 4
  }

  function jump(view: View) {
    controls.target.copy(view.target)
    camera.position.copy(view.position)
    camera.up.set(0, 1, 0)
    keepAboveGround()
  }

  function onStart() {
    move = null
    currentView = null
  }
  const onChange = () => stage.invalidate()
  controls.addEventListener('start', onStart)
  controls.addEventListener('change', onChange)

  return {
    controls,
    fog,
    setArea(bounds: Bounds, ground: HeightAt, minDistance: number) {
      heightAt = ground
      area = bounds
      extent = longestSide(bounds)
      controls.minDistance = minDistance
      controls.maxDistance = extent * 4
    },
    /** The view is recomputed on resize until the person moves the camera. */
    show(view: () => View, animate: boolean) {
      currentView = view
      const next = view()
      move = null
      if (animate && !prefersReducedMotion()) {
        const from = new Spherical().setFromVector3(camera.position.clone().sub(controls.target))
        const to = new Spherical().setFromVector3(next.position.clone().sub(next.target))
        // Turn the short way round.
        to.theta = from.theta + Math.atan2(Math.sin(to.theta - from.theta), Math.cos(to.theta - from.theta))
        move = { from, to, a: controls.target.clone(), b: next.target, t: 0 }
      } else {
        jump(next)
      }
      stage.invalidate()
    },
    resize() {
      if (currentView && !move) jump(currentView())
    },
    /** True while the camera is still moving. */
    update(dt: number): boolean {
      if (move) {
        move.t = Math.min(1, move.t + dt / 1.4)
        const k = smoothstep(move.t)
        const s = new Spherical(
          move.from.radius * (move.to.radius / move.from.radius) ** k,
          move.from.phi + (move.to.phi - move.from.phi) * k,
          move.from.theta + (move.to.theta - move.from.theta) * k,
        )
        controls.target.lerpVectors(move.a, move.b, k)
        camera.position.setFromSpherical(s).add(controls.target)
        keepAboveGround()
        if (move.t >= 1) move = null
        return true
      }
      const moving = controls.update()
      keepAboveGround()
      return moving
    },
    dispose() {
      controls.removeEventListener('start', onStart)
      controls.removeEventListener('change', onChange)
      controls.dispose()
    },
  }
}

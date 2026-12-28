import { Color, Fog } from 'three'
import { padBounds } from '@/core/geo'
import type {
  MapLayer, SceneCallbacks, ScoredTrek, Section, SectionScene, TrekAnalysis,
} from '@/core/types'
import { elevation } from '@/services/terrain'
import { loadMapImage } from '@/services/tiles'
import { sectionArea, SURROUNDINGS, surroundingsArea } from './areas'
import { createOrbit, dropDirection, frameView, inside, toWorld, type View } from './camera'
import { createEquipment, watchIcons, type EquipmentModels } from './equipment'
import { createJobs } from './jobs'
import { createStage, MIST } from './stage'
import { createTerrain, type HeightAt, type Terrain } from './terrain'
import { createTrail, createTrailStyle, type Trail } from './trail'
import { createPathBand, createWalkPath, type WalkPath } from './walk'

const ORBIT_FOV = 40
const WALK_FOV = 65
/** A calm walk, four times faster than in reality. */
const WALK_SPEED = 1.4 * 4
/** Fastest automatic turn, radians per second. */
const MAX_TURN = 0.6

export function createSectionScene(host: HTMLElement, callbacks: SceneCallbacks = {}): SectionScene {
  const stage = createStage(host, () => callbacks.onError?.('webgl'))
  if (!stage) {
    queueMicrotask(() => callbacks.onError?.('webgl'))
    return {
      show: async () => {}, setLayer: async () => {}, setMode() {}, play() {}, pause() {}, seek() {},
      capture: async () => new Blob([], { type: 'image/png' }), dispose() {},
    }
  }

  const { scene, canvas, camera } = stage
  const orbit = createOrbit(stage)
  const walkFog = new Fog(MIST, 300, 6000)
  const walkSky = new Color(MIST)
  const trailStyle = createTrailStyle()
  const jobs = createJobs((loading) => callbacks.onLoading?.(loading))

  let current: { trek: TrekAnalysis; section: Section } | null = null
  let loading: Promise<void> = Promise.resolve()
  let failed = false
  let layer: MapLayer = 'photo'
  let mode: 'orbit' | 'walk' = 'orbit'
  let terrain: Terrain | null = null
  let around: Terrain | null = null
  let trail: Trail | null = null
  let equipment: EquipmentModels | null = null
  const icons = watchIcons(stage, () => equipment, (tip) => callbacks.onEquipment?.(tip))
  let path: WalkPath | null = null
  let band: ReturnType<typeof createPathBand> | null = null

  let ratio = 0
  let playing = false
  let speed = 0
  let heading = 0
  /** Where the person looks, relative to the walking direction. */
  let yaw = 0
  let pitch = 0
  let slope = 0

  const ground: HeightAt = (x, y) => terrain?.heightAt(x, y) ?? NaN
  /** Where the trail lies: on the ground, or on a bridge. */
  let surface = ground

  function clear() {
    terrain?.dispose()
    around?.dispose()
    trail?.dispose()
    band?.dispose()
    equipment?.dispose()
    equipment = null
    terrain = around = trail = path = band = null
    stage!.invalidate()
  }

  function orbitView(): View {
    const { trek, section } = current!
    const out = dropDirection(trek, section, ground)
    const area = terrain!.bounds
    const points = trail!.points
      .slice(section.start, section.end + 1)
      .filter((p) => inside(area, { x: p.x, y: -p.z }))
    const peak = trail!.points[section.peak]!
    // Include the ground below the edge, so the void is in the picture; not all of a high
    // cliff, or the path would become tiny.
    const below = [20, 45, 70].map((d) => {
      const h = ground(peak.x + out.x * d, -peak.z + out.y * d)
      return toWorld(peak.x + out.x * d, -peak.z + out.y * d, Number.isNaN(h) ? peak.y : Math.max(h, peak.y - 70))
    })
    const foot = below[1]!
    const target = peak.clone()
    target.y -= Math.min(Math.max((peak.y - foot.y) / 2, 0), 35)
    // A quarter view shows depth better than facing the slope straight on.
    const turn = (25 * Math.PI) / 180
    return frameView(camera, {
      points: [...points, ...below], target,
      from: { x: out.x * Math.cos(turn) - out.y * Math.sin(turn), y: out.x * Math.sin(turn) + out.y * Math.cos(turn) },
      elevation: 20, minDistance: 150, heightAt: ground, margin: 1.15,
    })
  }

  function applyLevels(levels: Uint8Array) {
    trail?.setLevels(levels)
    band?.dispose()
    band = path && createPathBand(path, levels, surface)
    if (band) scene.add(band.object)
    showPath()
  }

  /** Screen-width line from outside, a band lying on the ground when walking on it. */
  function showPath() {
    if (trail) trail.object.visible = mode === 'orbit'
    if (band) band.object.visible = mode === 'walk'
    stage!.invalidate()
  }

  function report() {
    callbacks.onWalk?.(ratio, playing)
  }

  function placeWalker() {
    if (!path) return
    const pose = path.at(ratio)
    camera.position.copy(toWorld(pose.x, pose.y, pose.eye))
    camera.rotation.order = 'YXZ'
    camera.rotation.set(Math.min(Math.max(pitch + slope, -1.5), 1.5), -(heading + yaw), 0)
  }

  /** Jumps to a position, facing along the path. */
  function standAt(next: number) {
    if (!path) return
    ratio = Math.min(Math.max(next, path.from), path.to)
    heading = path.at(ratio).heading
    slope = path.at(ratio).pitch
    speed = 0
    placeWalker()
    stage!.invalidate()
  }

  function stop() {
    if (!playing) return
    playing = false
    report()
  }

  /** Switches view with a plain cut: flying from one to the other would swoop over the edge. */
  function enterMode() {
    const walking = mode === 'walk'
    playing = false
    orbit.controls.enabled = !walking
    showPath()
    camera.fov = walking ? WALK_FOV : ORBIT_FOV
    scene.fog = walking ? walkFog : orbit.fog
    scene.background = walking ? walkSky : null
    if (around) around.object.visible = walking
    canvas.style.cursor = 'grab'
    if (walking) {
      camera.near = 0.2
      camera.far = SURROUNDINGS * 4
      camera.updateProjectionMatrix()
      yaw = 0
      pitch = -0.08
      if (path) {
        standAt(path.from)
        report()
        void loadSurroundings()
      }
    } else {
      camera.updateProjectionMatrix()
      if (terrain && trail) orbit.show(orbitView, false)
    }
    equipment?.setWalking(walking)
    // Signs keep their size on screen although the lens changes
    equipment?.resize()
    stage!.invalidate()
  }

  async function drape(target: Terrain, wanted: MapLayer, signal: AbortSignal) {
    const image = await loadMapImage(wanted, target.bounds, current!.trek.origin, signal)
    if (signal.aborted) return
    target.setImage(image, stage!.maxAnisotropy)
    stage!.invalidate()
  }

  function loadImage(): Promise<void> {
    if (!current || !terrain) return Promise.resolve()
    const target = terrain
    const wanted = layer
    return jobs.run('tiles', async (signal) => {
      await drape(target, wanted, signal)
      if (!signal.aborted) stage!.setRelief(wanted)
    }, () => {
      target.setImage(null)
      stage!.setRelief(null)
      callbacks.onError?.('tiles')
    })
  }

  /** Without the distant landscape the block would end in empty mist and look like a bigger void than it is. */
  function loadSurroundings(): Promise<void> {
    if (!current || !terrain || mode !== 'walk') return Promise.resolve()
    const { trek, section } = current
    const inner = terrain
    const { bounds, cell } = surroundingsArea(trek, section)
    const wanted = layer
    return jobs.run('surroundings', async (signal) => {
      if (!around) {
        const grid = await elevation.grid(bounds, trek.origin, cell, signal)
        if (signal.aborted) return
        around = createTerrain(grid, { around: inner })
        around.object.visible = mode === 'walk'
        scene.add(around.object)
        stage!.invalidate()
      }
      await drape(around, wanted, signal)
    }, () => {}) // Decoration only: the detailed terrain reports its own errors.
  }

  async function load(trek: TrekAnalysis, scored: ScoredTrek, section: Section) {
    const { bounds, cell } = sectionArea(trek, section)
    await jobs.run('terrain', async (signal) => {
      const grid = await elevation.grid(bounds, trek.origin, cell, signal)
      if (signal.aborted) return
      terrain = createTerrain(grid, { skirt: true })
      equipment = createEquipment(stage!, trek, bounds)
      surface = equipment.place(ground)
      trail = createTrail(trek.samples, surface, trailStyle, 2, bounds)
      trail.highlight(section)
      path = createWalkPath(trek.samples, section, padBounds(bounds, -20), surface)
      applyLevels(scored.levels)
      scene.add(terrain.object, trail.object)
      stage!.setRelief(null)
      orbit.setArea(bounds, ground, 40)
      enterMode()
      await loadImage()
    }, () => {
      failed = true
      clear()
      callbacks.onError?.('terrain')
    })
  }

  // Looking around while walking
  let drag: { id: number; x: number; y: number } | null = null
  const onDown = (event: PointerEvent) => {
    if (mode !== 'walk' || drag || event.button !== 0) return
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY }
    canvas.setPointerCapture(event.pointerId)
    canvas.style.cursor = 'grabbing'
  }
  const onMove = (event: PointerEvent) => {
    if (!drag || event.pointerId !== drag.id) return
    const perPixel = (camera.fov * Math.PI) / 180 / stage.size.height
    yaw -= (event.clientX - drag.x) * perPixel
    pitch = Math.min(Math.max(pitch + (event.clientY - drag.y) * perPixel, -1.4), 1.2)
    drag.x = event.clientX
    drag.y = event.clientY
    placeWalker()
    stage.invalidate()
  }
  const onUp = (event: PointerEvent) => {
    if (event.pointerId !== drag?.id) return
    drag = null
    canvas.style.cursor = 'grab'
  }
  canvas.addEventListener('pointerdown', onDown)
  canvas.addEventListener('pointermove', onMove)
  canvas.addEventListener('pointerup', onUp)
  canvas.addEventListener('pointercancel', onUp)

  /** True while something still moves. */
  function advance(dt: number): boolean {
    if (mode === 'orbit') return orbit.update(dt)
    if (!path) return false
    // Ease in and out of the walk.
    speed += ((playing ? WALK_SPEED : 0) - speed) * Math.min(1, dt * 3)
    if (!playing && speed < 0.05) speed = 0
    if (speed > 0) {
      ratio = Math.min(path.to, ratio + (speed * dt) / path.length)
      const { heading: target, pitch: incline } = path.at(ratio)
      slope += (incline - slope) * Math.min(1, dt * 2)
      const turn = (target - heading) * Math.min(1, dt * 2)
      heading += Math.min(Math.max(turn, -MAX_TURN * dt), MAX_TURN * dt)
      if (ratio >= path.to) {
        speed = 0
        playing = false
      }
      placeWalker()
      report()
    }
    return playing || speed > 0
  }
  stage.onFrame = (dt) => {
    const moving = advance(dt)
    equipment?.update()
    icons.refresh()
    return moving
  }
  stage.onResize = () => {
    if (mode === 'orbit' && terrain && trail) orbit.resize()
    equipment?.resize()
    equipment?.update()
    icons.refresh()
  }

  return {
    show(trek, scored, section) {
      // A settings change keeps the same stretch: only the colours differ.
      if (section && current && !failed && current.trek === trek && current.section.id === section.id) {
        current.section = section
        applyLevels(scored.levels)
        return loading
      }
      jobs.cancelAll()
      stop()
      clear()
      ratio = 0
      failed = false
      current = section ? { trek, section } : null
      loading = section ? load(trek, scored, section) : Promise.resolve()
      return loading
    },
    async setLayer(next) {
      if (next === layer) return
      layer = next
      await Promise.all([loadImage(), loadSurroundings()])
    },
    setMode(next) {
      if (next === mode) return
      mode = next
      enterMode()
    },
    play() {
      if (mode !== 'walk' || !path || playing) return
      if (ratio >= path.to) standAt(path.from)
      playing = true
      report()
      stage.invalidate()
    },
    pause: stop,
    seek(next) {
      if (mode !== 'walk') return
      standAt(next)
      report()
    },
    capture: () => stage.capture(),
    dispose() {
      jobs.cancelAll()
      icons.dispose()
      playing = false
      canvas.removeEventListener('pointerdown', onDown)
      canvas.removeEventListener('pointermove', onMove)
      canvas.removeEventListener('pointerup', onUp)
      canvas.removeEventListener('pointercancel', onUp)
      clear()
      trailStyle.dispose()
      orbit.dispose()
      stage.dispose()
    },
  }
}

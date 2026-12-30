import { Color, Fog } from 'three'
import { padBounds } from '@/core/geo'
import type { MapLayer, SceneCallbacks, ScoredTrek, Section, TrekAnalysis, WalkScene } from '@/core/types'
import { elevation } from '@/services/terrain'
import { loadMapImage } from '@/services/tiles'
import { sectionArea, SURROUNDINGS, surroundingsArea } from './areas'
import { toWorld } from './camera'
import { createEquipment, watchIcons, type EquipmentModels } from './equipment'
import { createJobs } from './jobs'
import { createStage, MIST } from './stage'
import { createTerrain, type HeightAt, type Terrain } from './terrain'
import { createPathBand, createWalkPath, type WalkPath } from './walk'

const FOV = 65
/** A calm walk, four times faster than in reality. */
const WALK_SPEED = 1.4 * 4
/** Fastest automatic turn, radians per second. */
const MAX_TURN = 0.6

/** Eye-level view along one section, on terrain as fine as the source allows. */
export function createWalkScene(host: HTMLElement, callbacks: SceneCallbacks = {}): WalkScene {
  const stage = createStage(host, () => callbacks.onError?.('webgl'))
  if (!stage) {
    queueMicrotask(() => callbacks.onError?.('webgl'))
    return { show: async () => {}, setLayer: async () => {}, play() {}, pause() {}, seek() {}, dispose() {} }
  }

  const { scene, canvas, camera } = stage
  scene.fog = new Fog(MIST, 300, 6000)
  scene.background = new Color(MIST)
  camera.fov = FOV
  camera.near = 0.2
  camera.far = SURROUNDINGS * 4
  camera.updateProjectionMatrix()
  canvas.style.cursor = 'grab'
  const jobs = createJobs((loading) => callbacks.onLoading?.(loading))

  let current: { trek: TrekAnalysis; section: Section } | null = null
  let loading: Promise<void> = Promise.resolve()
  let failed = false
  let layer: MapLayer = 'photo'
  let terrain: Terrain | null = null
  let around: Terrain | null = null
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
    band?.dispose()
    equipment?.dispose()
    equipment = null
    terrain = around = path = band = null
    stage!.invalidate()
  }

  function applyLevels(levels: Uint8Array) {
    band?.dispose()
    band = path && createPathBand(path, levels, surface)
    if (band) scene.add(band.object)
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
    if (!current || !terrain) return Promise.resolve()
    const { trek, section } = current
    const inner = terrain
    const { bounds, cell } = surroundingsArea(trek, section)
    const wanted = layer
    return jobs.run('surroundings', async (signal) => {
      if (!around) {
        const grid = await elevation.grid(bounds, trek.origin, cell, signal)
        if (signal.aborted) return
        around = createTerrain(grid, { around: inner })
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
      equipment.setWalking(true)
      path = createWalkPath(trek.samples, section, padBounds(bounds, -20), surface)
      applyLevels(scored.levels)
      scene.add(terrain.object)
      stage!.setRelief(null)
      yaw = 0
      pitch = -0.08
      if (path) {
        standAt(ratio)
        report()
      }
      void loadSurroundings()
      await loadImage()
    }, () => {
      failed = true
      clear()
      callbacks.onError?.('terrain')
    })
  }

  // Looking around
  let drag: { id: number; x: number; y: number } | null = null
  const onDown = (event: PointerEvent) => {
    if (drag || event.button !== 0) return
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
    equipment?.resize()
    equipment?.update()
    icons.refresh()
  }

  return {
    show(trek, scored, section, from = 0) {
      // A settings change keeps the same stretch: only the colours differ.
      if (current && !failed && current.trek === trek && current.section.id === section.id) {
        current.section = section
        applyLevels(scored.levels)
        return loading
      }
      jobs.cancelAll()
      stop()
      clear()
      ratio = from
      failed = false
      current = { trek, section }
      loading = load(trek, scored, section)
      return loading
    },
    async setLayer(next) {
      if (next === layer) return
      layer = next
      await Promise.all([loadImage(), loadSurroundings()])
    },
    play() {
      if (!path || playing) return
      if (ratio >= path.to) standAt(path.from)
      playing = true
      report()
      stage.invalidate()
    },
    pause: stop,
    seek(next) {
      standAt(next)
      report()
    },
    dispose() {
      jobs.cancelAll()
      icons.dispose()
      playing = false
      canvas.removeEventListener('pointerdown', onDown)
      canvas.removeEventListener('pointermove', onMove)
      canvas.removeEventListener('pointerup', onUp)
      canvas.removeEventListener('pointercancel', onUp)
      clear()
      stage.dispose()
    },
  }
}

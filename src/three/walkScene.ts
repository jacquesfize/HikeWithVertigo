import { Color, Fog, Vector3 } from 'three'
import { padBounds } from '@/core/geo'
import type { HeightGrid, MapLayer, SceneCallbacks, ScoredTrek, Section, TrackSample, TrekAnalysis, WalkScene } from '@/core/types'
import { elevation } from '@/services/terrain'
import { loadMapImage } from '@/services/tiles'
import { sectionArea, stretchArea, SURROUNDINGS, surroundingsArea } from './areas'
import { createArrows, type Way } from './arrows'
import { toWorld } from './camera'
import { createEquipment, watchIcons, type EquipmentModels } from './equipment'
import { createJobs } from './jobs'
import { createStage, MIST } from './stage'
import { createTerrain, sampleHeight, type HeightAt, type Terrain } from './terrain'
import { createPathBand, createWalkPath, goesOn, walkReach, type WalkPath } from './walk'

const FOV = 65
/** A calm walk, four times faster than in reality. */
const WALK_SPEED = 1.4 * 4
/** Fastest automatic turn, radians per second. */
const MAX_TURN = 0.6

/** The path stays this far from the border of its terrain, metres. */
const EDGE = 20
/** Metres left when the next block starts loading: about 20 s of walking, as long as IGN may take. */
const LOOK_AHEAD = 120
/** The distant landscape is replaced once the walker is this far from its centre, metres. */
const FAR_REACH = 800
/** A short press still makes a few steps, ms. */
const SHORTEST = 500

/** Coarse landscape around the walker, centred on x and y, and the map draped on it. */
interface Far { x: number; y: number; grid: HeightGrid; layer: MapLayer | null; image: HTMLCanvasElement | null }

/** Eye-level view starting on one section, on terrain as fine as the source allows. */
export function createWalkScene(host: HTMLElement, callbacks: SceneCallbacks = {}): WalkScene {
  const stage = createStage(host, () => callbacks.onError?.('webgl'))
  if (!stage) {
    queueMicrotask(() => callbacks.onError?.('webgl'))
    return { show: async () => {}, setLayer: async () => {}, play() {}, pause() {}, move() {}, seek() {}, dispose() {} }
  }

  const { scene, canvas, camera } = stage
  scene.fog = new Fog(MIST, 300, 6000)
  scene.background = new Color(MIST)
  camera.fov = FOV
  camera.near = 0.2
  camera.far = SURROUNDINGS * 4
  camera.updateProjectionMatrix()
  canvas.style.cursor = 'grab'
  /** Loading ahead stays silent until the walker has to wait for it. */
  let busy = false
  let ahead = false
  const jobs = createJobs((loading) => {
    busy = loading
    tellLoading()
  })
  const tellLoading = () => callbacks.onLoading?.(busy && (!ahead || !!blocked()))

  let current: { trek: TrekAnalysis; scored: ScoredTrek; section: Section } | null = null
  let loading: Promise<void> = Promise.resolve()
  let failed = false
  /** Jumping to a place whose terrain is still loading: `dist` is not on the current path. */
  let jumping = false
  let imageFailed = false
  /** The stretch ahead could not be loaded; tried again at the next move. */
  let aheadFailed = false
  let layer: MapLayer = 'photo'
  let terrain: Terrain | null = null
  let around: Terrain | null = null
  /** Kept to be fitted around each new block. */
  let far: Far | null = null
  let equipment: EquipmentModels | null = null
  const icons = watchIcons(stage, () => equipment, (tip) => callbacks.onEquipment?.(tip))
  const arrows = createArrows(stage)
  let path: WalkPath | null = null
  let band: ReturnType<typeof createPathBand> | null = null
  /** Replaced terrains, freed once the new ones are drawn: otherwise their shaders would be compiled again. */
  let retired: { terrain: Terrain; frames: number }[] = []

  /** Metres along the trail. */
  let dist = 0
  let playing = false
  /** Where the automatic walk stops. */
  let goal = 0
  /** Walking by hand: 1 along the trail, -1 against it. */
  let moving: Way = 0
  let movingSince = 0
  let release = 0
  /** Metres per second, negative against the trail. */
  let speed = 0
  let heading = 0
  /** Where the person looks, relative to the direction of the trail. */
  let yaw = 0
  let pitch = 0
  let slope = 0
  /** Two blocks differ by a few centimetres: this gap closes slowly instead of jolting the view. */
  const gap = new Vector3()

  const ground: HeightAt = (x, y) => terrain?.heightAt(x, y) ?? NaN
  /** Where the trail lies: on the ground, or on a bridge. */
  let surface = ground

  function clear() {
    terrain?.dispose()
    around?.dispose()
    band?.dispose()
    equipment?.dispose()
    for (const r of retired) r.terrain.dispose()
    retired = []
    equipment = null
    terrain = around = path = band = null
    arrows.hide()
    stage!.invalidate()
  }

  function applyLevels(levels: Uint8Array) {
    band?.dispose()
    band = path && createPathBand(path, levels, surface)
    if (band) scene.add(band.object)
    stage!.invalidate()
  }

  /** Direction in which the walker stands at the edge of the loaded terrain and wants to go on; 0 if none. */
  function blocked(): number {
    const direction = playing ? 1 : moving
    if (!path || !direction || jumping) return 0
    return (direction > 0 ? dist >= path.to : dist <= path.from) ? direction : 0
  }

  /** The trail itself goes no further, whatever is loaded. */
  function atTrailEnd(direction: number): boolean {
    if (!path || !current || jumping) return false
    const [edge, sample] = direction > 0 ? [path.to, path.last] : [path.from, path.first]
    return dist === edge && !goesOn(current.trek.samples, sample, direction)
  }

  function report() {
    callbacks.onWalk?.(dist, playing, atTrailEnd(1) || atTrailEnd(-1))
  }

  function placeWalker() {
    if (!path) return
    const pose = path.at(dist)
    camera.position.copy(toWorld(pose.x, pose.y, pose.eye)).add(gap)
    camera.rotation.order = 'YXZ'
    camera.rotation.set(Math.min(Math.max(pitch + slope, -1.5), 1.5), -(heading + yaw), 0)
  }

  /** Jumps to a position on the loaded terrain, facing along the path. */
  function standAt(next: number) {
    if (!path) return
    dist = Math.min(Math.max(next, path.from), path.to)
    heading = path.at(dist).heading
    slope = path.at(dist).pitch
    speed = 0
    gap.set(0, 0, 0)
    placeWalker()
    stage!.invalidate()
  }

  /** Walks by hand, along the trail or against it. */
  function walk(way: 1 | -1) {
    if (!path) return
    clearTimeout(release)
    movingSince = performance.now()
    moving = way
    aheadFailed = false
    stop()
    stage!.invalidate()
  }
  function letGo() {
    clearTimeout(release)
    if (!moving) return
    release = window.setTimeout(() => {
      moving = 0
      tellLoading()
      stage!.invalidate()
    }, Math.max(0, movingSince + SHORTEST - performance.now()))
  }

  /** Goes to a place of the section, loading its terrain if the walk had left it. */
  function goTo(next: number) {
    if (!path || !current) return
    if (next >= path.from && next <= path.to) {
      standAt(next)
      report()
    } else {
      dist = next
      speed = 0
      report()
      loading = load()
    }
  }

  function stop() {
    if (!playing) return
    playing = false
    report()
    tellLoading()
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
    imageFailed = false
    return jobs.run('tiles', async (signal) => {
      await drape(target, wanted, signal)
      if (!signal.aborted) stage!.setRelief(wanted)
    }, () => {
      imageFailed = true
      target.setImage(null)
      stage!.setRelief(null)
      callbacks.onError?.('tiles')
    })
  }

  const farFits = (at: TrackSample) => !!far && Math.hypot(far.x - at.x, far.y - at.y) < FAR_REACH

  async function loadFar(at: TrackSample, signal: AbortSignal): Promise<Far> {
    const { bounds, cell } = surroundingsArea(at)
    return { x: at.x, y: at.y, grid: await elevation.grid(bounds, current!.trek.origin, cell, signal), layer: null, image: null }
  }

  function showFar() {
    if (!far || !terrain) return
    around = createTerrain(far.grid, { around: terrain })
    if (far.image) around.setImage(far.image, stage!.maxAnisotropy)
    scene.add(around.object)
    stage!.invalidate()
  }

  /** Without the distant landscape the block would end in empty mist and look like a bigger void than it is. */
  function loadSurroundings(at: TrackSample): Promise<void> {
    if (!current || !terrain) return Promise.resolve()
    const { origin } = current.trek
    const wanted = layer
    return jobs.run('surroundings', async (signal) => {
      if (!farFits(at)) {
        const next = await loadFar(at, signal)
        if (signal.aborted) return
        far = next
        around?.dispose()
        around = null
      }
      const shown = far!
      if (!around) showFar()
      if (shown.layer === wanted) return
      const image = await loadMapImage(wanted, shown.grid.bounds, origin, signal)
      if (signal.aborted) return
      Object.assign(shown, { image, layer: wanted })
      around?.setImage(image, stage!.maxAnisotropy)
      stage!.invalidate()
    }, () => {}) // Decoration only: the detailed terrain reports its own errors.
  }

  /** Stands the trail and its equipment on a new block. */
  function build(grid: HeightGrid, start: number) {
    const { trek, scored } = current!
    terrain = createTerrain(grid, { skirt: true })
    equipment = createEquipment(stage!, trek, grid.bounds)
    surface = equipment.place(ground)
    equipment.setWalking(true)
    path = createWalkPath(trek.samples, start, padBounds(grid.bounds, -EDGE), surface)
    applyLevels(scored.levels)
    scene.add(terrain.object)
  }

  /** Terrain around `dist`, a place of the section. */
  async function load() {
    const { trek, section } = current!
    const { samples } = trek
    ahead = false
    aheadFailed = false
    jumping = true
    // Within the section: where the recording has a gap, two samples share one distance
    let at = section.start
    while (at < section.end && samples[at]!.dist < dist) at++
    // The block of the section is the one saved for offline use, but a very long section goes out of it
    let area = sectionArea(trek, section)
    let start = section.peak
    const [first, last] = walkReach(samples, start, padBounds(area.bounds, -EDGE))
    if (at < first || at > last) {
      area = stretchArea(samples[at]!)
      start = at
    }
    await jobs.run('terrain', async (signal) => {
      const grid = await elevation.grid(area.bounds, trek.origin, area.cell, signal)
      if (signal.aborted) return
      jobs.cancel('tiles')
      jobs.cancel('surroundings')
      clear()
      jumping = false
      build(grid, start)
      stage!.setRelief(null)
      yaw = 0
      pitch = -0.08
      if (path) {
        standAt(dist)
        report()
      }
      void loadSurroundings(samples[start]!)
      await loadImage()
    }, () => {
      failed = true
      jumping = false
      playing = false
      moving = 0
      clear()
      callbacks.onError?.('terrain')
    })
  }

  /** Replaces the block by one around the end of the loaded path, once complete, so that the walk goes on unbroken. */
  function loadAhead(direction: number) {
    const { trek } = current!
    const start = direction > 0 ? path!.last : path!.first
    const at = trek.samples[start]!
    const { bounds, cell } = stretchArea(at)
    const wanted = layer
    ahead = true
    aheadFailed = false
    void jobs.run('terrain', async (signal) => {
      const [grid, image, nextFar] = await Promise.all([
        elevation.grid(bounds, trek.origin, cell, signal),
        loadMapImage(wanted, bounds, trek.origin, signal).catch(() => null),
        farFits(at) ? null : loadFar(at, signal).then(async (next) => {
          next.image = await loadMapImage(wanted, next.grid.bounds, trek.origin, signal).catch(() => null)
          if (next.image) next.layer = wanted
          return next
        }).catch(() => null),
      ])
      if (signal.aborted) return
      // Offline only part of it may be saved: the walker would cross a hole
      const [first, last] = walkReach(trek.samples, start, padBounds(bounds, -EDGE))
      if (trek.samples.slice(first, last + 1).some((s) => Number.isNaN(sampleHeight(grid, s.x, s.y)))) throw new Error('Incomplete terrain')

      jobs.cancel('tiles')
      jobs.cancel('surroundings')
      const before = camera.position.clone()
      for (const old of [terrain, around]) {
        if (!old) continue
        old.object.removeFromParent()
        retired.push({ terrain: old, frames: 0 })
      }
      band?.dispose()
      equipment?.dispose()
      around = band = null
      build(grid, start)
      if (nextFar) far = nextFar
      showFar()
      terrain!.setImage(image, stage!.maxAnisotropy)
      stage!.setRelief(image && wanted)
      imageFailed = !image
      if (!image) callbacks.onError?.('tiles')
      gap.set(0, 0, 0)
      placeWalker()
      gap.copy(before.sub(camera.position))
      placeWalker()
      report()
      stage!.invalidate()
      // Its map may still have been on the way
      void loadSurroundings(at)
    }, () => {
      aheadFailed = true
      giveUp()
    })
  }

  /** Stops the walker who has reached terrain that could not be loaded. */
  function giveUp() {
    if (!aheadFailed || !blocked()) return
    moving = 0
    stop()
    callbacks.onError?.('terrain')
  }

  /** Loads the rest of the trail before the walker gets there. */
  function lookAhead(direction: number) {
    if (!path || !current || jobs.active('terrain') || aheadFailed) return
    if (playing && goal <= path.to) return
    if ((direction > 0 ? path.to - dist : dist - path.from) > LOOK_AHEAD) return
    if (goesOn(current.trek.samples, direction > 0 ? path.last : path.first, direction)) loadAhead(direction)
  }

  // Looking around
  let drag: { id: number; x: number; y: number } | null = null
  /** Pointer holding an arrow down; a second finger can look around meanwhile. */
  let holding: number | null = null
  let hovered: Way = 0
  const point = (event: { clientX: number; clientY: number }): Way => {
    const box = canvas.getBoundingClientRect()
    return arrows.at(event.clientX - box.left, event.clientY - box.top)
  }
  function hover(way: Way) {
    if (way === hovered) return
    hovered = way
    canvas.style.cursor = way ? 'pointer' : 'grab'
    stage!.invalidate()
  }
  const onDown = (event: PointerEvent) => {
    if (event.button !== 0) return
    const way = holding === null ? point(event) : 0
    if (way) {
      holding = event.pointerId
      canvas.setPointerCapture(event.pointerId)
      walk(way)
      return
    }
    if (drag) return
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY }
    canvas.setPointerCapture(event.pointerId)
    canvas.style.cursor = 'grabbing'
  }
  const onMove = (event: PointerEvent) => {
    if (!drag && holding === null && event.pointerType !== 'touch') hover(point(event))
    if (!drag || event.pointerId !== drag.id) return
    const perPixel = (camera.fov * Math.PI) / 180 / stage.size.height
    yaw -= (event.clientX - drag.x) * perPixel
    pitch = Math.min(Math.max(pitch + (event.clientY - drag.y) * perPixel, -1.4), 1.2)
    drag.x = event.clientX
    drag.y = event.clientY
    placeWalker()
    stage.invalidate()
  }
  const onLeave = () => hover(0)
  // On a phone a swipe over the view scrolls the page; a finger held on an arrow must not
  const onTouch = (event: TouchEvent) => { if (point(event.changedTouches[0]!)) event.preventDefault() }
  // Holding a finger down must not open a menu
  const onMenu = (event: Event) => { if (holding !== null) event.preventDefault() }
  const onUp = (event: PointerEvent) => {
    if (event.pointerId === holding) {
      holding = null
      letGo()
    }
    if (event.pointerId !== drag?.id) return
    drag = null
    canvas.style.cursor = 'grab'
  }
  canvas.addEventListener('pointerdown', onDown)
  canvas.addEventListener('pointermove', onMove)
  canvas.addEventListener('pointerup', onUp)
  canvas.addEventListener('pointercancel', onUp)
  canvas.addEventListener('pointerleave', onLeave)
  canvas.addEventListener('contextmenu', onMenu)
  canvas.addEventListener('touchstart', onTouch, { passive: false })

  /** True while something still moves. */
  function advance(dt: number): boolean {
    if (!path || jumping) return false
    const direction = playing ? 1 : moving
    // Ease in and out of the walk.
    speed += (direction * WALK_SPEED - speed) * Math.min(1, dt * 3)
    if (!direction && Math.abs(speed) < 0.05) speed = 0
    const settling = gap.lengthSq() > 1e-5
    if (settling) gap.multiplyScalar(Math.exp(-dt * 2))
    else gap.set(0, 0, 0)
    if (speed) {
      dist = Math.min(Math.max(dist + speed * dt, path.from), path.to)
      if (playing && dist >= goal) {
        dist = goal
        speed = 0
        playing = false
      }
      const { heading: target, pitch: incline } = path.at(dist)
      slope += (incline - slope) * Math.min(1, dt * 2)
      // Each block counts its angles from its own start
      const turn = Math.atan2(Math.sin(target - heading), Math.cos(target - heading)) * Math.min(1, dt * 2)
      heading += Math.min(Math.max(turn, -MAX_TURN * dt), MAX_TURN * dt)
      if (direction) lookAhead(direction)
      const wall = blocked()
      if (wall) {
        speed = 0
        if (atTrailEnd(wall)) {
          playing = false
          moving = 0
        }
        tellLoading()
        giveUp()
      }
      report()
    }
    if (speed || settling) placeWalker()
    // Waiting for terrain needs no drawing: its arrival asks for a frame
    return settling || !!speed || ((playing || !!moving) && !blocked())
  }

  /** The first frame draws the new terrain, the next one may free the old. */
  function free(): boolean {
    for (const r of retired) if (r.frames++) r.terrain.dispose()
    retired = retired.filter((r) => r.frames < 2)
    return retired.length > 0
  }
  stage.onFrame = (dt) => {
    const active = advance(dt)
    const freeing = free()
    if (path) {
      arrows.update(heading, heading + yaw, (way) => !atTrailEnd(way))
      arrows.highlight(moving || hovered)
    }
    equipment?.update()
    icons.refresh()
    return active || freeing
  }
  stage.onResize = () => {
    equipment?.resize()
    equipment?.update()
    icons.refresh()
  }

  return {
    show(trek, scored, section, from = section.startDist) {
      // A settings change keeps the same stretch: only the colours differ.
      if (current && !failed && current.trek === trek && current.section.id === section.id) {
        Object.assign(current, { section, scored })
        applyLevels(scored.levels)
        if (imageFailed) void loadImage()
        if (aheadFailed) {
          aheadFailed = false
          for (const direction of [1, -1]) if (path && dist === (direction > 0 ? path.to : path.from)) lookAhead(direction)
        }
        return loading
      }
      jobs.cancelAll()
      stop()
      clear()
      moving = 0
      far = null
      dist = from
      failed = false
      current = { trek, scored, section }
      loading = load()
      return loading
    },
    async setLayer(next) {
      if (next === layer) return
      layer = next
      if (!current) return
      const { samples } = current.trek
      await Promise.all([loadImage(), loadSurroundings(samples[path?.first ?? current.section.peak]!)])
    },
    play() {
      if (!path || !current || playing) return
      const { section, scored } = current
      moving = 0
      aheadFailed = false
      if (Math.abs(dist - section.endDist) < 1 || atTrailEnd(1)) goTo(section.startDist)
      goal = scored.sections.find((s) => s.endDist > dist + 1)?.endDist ?? Infinity
      playing = true
      report()
      stage.invalidate()
    },
    pause: stop,
    move(direction) {
      // Someone who has turned round walks the other way
      if (direction) walk((Math.cos(yaw) < 0 ? -direction : direction) as 1 | -1)
      else letGo()
    },
    seek: goTo,
    dispose() {
      jobs.cancelAll()
      icons.dispose()
      playing = false
      canvas.removeEventListener('pointerdown', onDown)
      canvas.removeEventListener('pointermove', onMove)
      canvas.removeEventListener('pointerup', onUp)
      canvas.removeEventListener('pointercancel', onUp)
      canvas.removeEventListener('pointerleave', onLeave)
      canvas.removeEventListener('contextmenu', onMenu)
      canvas.removeEventListener('touchstart', onTouch)
      clearTimeout(release)
      clear()
      arrows.dispose()
      stage.dispose()
    },
  }
}

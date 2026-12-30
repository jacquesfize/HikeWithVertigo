import { Box3, Vector3 } from 'three'
import { longestSide } from '@/core/geo'
import type { MapLayer, OverviewScene, SceneCallbacks, ScoredTrek, Section, TrekAnalysis } from '@/core/types'
import { elevation } from '@/services/terrain'
import { loadMapImage } from '@/services/tiles'
import { overviewArea, sectionArea } from './areas'
import { createOrbit, dropDirection, frameView, headingAt, isClear, toWorld, type View } from './camera'
import { createContourLabels } from './contours'
import { createDetail } from './detail'
import { createEquipment, watchIcons, type EquipmentModels } from './equipment'
import { createJobs } from './jobs'
import { createMarker, type Marker } from './markers'
import { nearestSection } from './pick'
import { createStage } from './stage'
import { createTerrain, type HeightAt, type Terrain } from './terrain'
import { createTrail, createTrailStyle, type Trail } from './trail'

/** A press that moves further than this is a drag, pixels. */
const DRAG = 6
/** The walker is put down less precisely than a click, pixels. */
const AIM = 30

export function createOverviewScene(host: HTMLElement, callbacks: SceneCallbacks = {}): OverviewScene {
  const stage = createStage(host, () => callbacks.onError?.('webgl'))
  if (!stage) {
    queueMicrotask(() => callbacks.onError?.('webgl'))
    return {
      setTrek: async () => {}, setLevels() {}, setLayer: async () => {}, setContours() {}, select() {}, visit() {}, hover() {}, aim: () => null, setInsets() {},
      capture: async () => new Blob([], { type: 'image/png' }), dispose() {},
    }
  }

  const { scene, canvas, camera } = stage
  const orbit = createOrbit(stage)
  scene.fog = orbit.fog
  const jobs = createJobs((loading) => callbacks.onLoading?.(loading))
  const dot = createMarker(stage, 'dot')
  const trailStyle = createTrailStyle()
  /** Width of the contour lines, shared by the overview and the sharper square. */
  const contours = { value: 0 }

  let trek: TrekAnalysis | null = null
  let scored: ScoredTrek | null = null
  let selected: Section | null = null
  /** The camera was sent to a point, away from the selected section. */
  let visiting = false
  let layer: MapLayer = 'ign'
  let terrain: Terrain | null = null
  let trail: Trail | null = null
  let ends: { marker: Marker; index: number }[] = []
  let equipment: EquipmentModels | null = null
  const icons = watchIcons(stage, () => equipment, (tip) => callbacks.onEquipment?.(tip))
  let hovered: number | null = null
  /** Metres per pixel of the overview image; Infinity until it is loaded. */
  let mapResolution = Infinity

  const coarse: HeightAt = (x, y) => terrain?.heightAt(x, y) ?? NaN
  const detail = createDetail(
    stage, orbit.controls.target, coarse,
    () => (trek && terrain && mapResolution < Infinity ? { terrain, origin: trek.origin, layer, resolution: mapResolution, saved: selected && sectionArea(trek, selected) } : null),
    (cell) => layTrail(Math.max(2, cell)),
    contours,
  )
  const ground = detail.heightAt
  const altitudes = createContourLabels(
    stage, ground, () => trail?.points ?? [],
    () => (terrain ? camera.position.distanceTo(orbit.controls.target) + longestSide(terrain.bounds) * 1.5 : 0),
  )

  const placeDot = () => dot.place(hovered === null ? null : trail?.points[hovered] ?? null)

  /** Lays the trail and its markers on the current ground. */
  function layTrail(step: number) {
    trail?.dispose()
    const surface = equipment?.place(ground) ?? ground
    trail = createTrail(trek!.samples, surface, trailStyle, step)
    scene.add(trail.object)
    for (const { marker, index } of ends) marker.place(trail.points[index]!)
    placeDot()
    applyLevels()
    trail.highlight(selected)
    altitudes.refresh()
  }

  function clear() {
    altitudes.clear()
    detail.drop()
    terrain?.dispose()
    trail?.dispose()
    for (const { marker } of ends) marker.dispose()
    equipment?.dispose()
    terrain = trail = equipment = null
    ends = []
    hovered = null
    mapResolution = Infinity
    placeDot()
    stage!.invalidate()
  }

  function wholeTrail(): View {
    const b = trek!.bounds
    const points = trail!.points
    let low = Infinity
    let high = -Infinity
    for (const p of points) {
      low = Math.min(low, p.y)
      high = Math.max(high, p.y)
    }
    return frameView(camera, {
      points,
      target: toWorld((b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2, (low + high) / 2),
      from: { x: 0, y: -1 }, elevation: 48, minDistance: 300, heightAt: () => NaN, margin: 1.2, free: stage!.free,
    })
  }

  function sectionView(section: Section): View {
    const out = dropDirection(trek!, section, ground)
    const peak = trail!.points[section.peak]!
    // Include the ground below the edge, so the void is in the picture; not all of a high
    // cliff, or the path would become tiny.
    const below = [20, 45, 70].map((d) => {
      const [x, y] = [peak.x + out.x * d, -peak.z + out.y * d]
      const h = ground(x, y)
      return toWorld(x, y, Number.isNaN(h) ? peak.y : Math.max(h, peak.y - 70))
    })
    const target = peak.clone()
    target.y -= Math.min(Math.max((peak.y - below[1]!.y) / 2, 0), 35)
    // A quarter view shows depth better than facing the slope straight on.
    const turn = (25 * Math.PI) / 180
    return frameView(camera, {
      points: [...trail!.points.slice(section.start, section.end + 1), ...below], target,
      from: { x: out.x * Math.cos(turn) - out.y * Math.sin(turn), y: out.x * Math.sin(turn) + out.y * Math.cos(turn) },
      elevation: 24, minDistance: 260, heightAt: ground, margin: 1.2, free: stage!.free,
    })
  }

  /** From beside the trail, on the lower side, where nothing stands in front. */
  function pointView(index: number): View {
    const { x, y } = trek!.samples[index]!
    const h = headingAt(trek!.samples, index)
    const lower = ground(x + h.y * 30, y - h.x * 30) < ground(x - h.y * 30, y + h.x * 30) ? 1 : -1
    // A quarter view shows a shape better than its side
    const from = { x: h.y * lower - h.x * 0.6, y: -h.x * lower - h.y * 0.6 }
    const target = trail!.points[index]!.clone()
    target.y += 4
    return frameView(camera, { points: [target], target, from, elevation: 25, minDistance: 110, heightAt: ground, free: stage!.free })
  }

  /** A stretch of trail seen from a given side, high enough for its sections to stand apart. */
  function stretchView(from: number, to: number, side: { x: number; y: number }): View {
    const points = trail!.points.slice(from, to + 1)
    const target = new Box3().setFromPoints(points).getCenter(new Vector3())
    const length = Math.hypot(side.x, side.y)
    return frameView(camera, {
      points, target, from: length > 1 ? { x: side.x / length, y: side.y / length } : { x: 0, y: -1 },
      elevation: 46, minDistance: 260, heightAt: ground, margin: 1.5, free: stage!.free,
    })
  }

  function showSelection(animate: boolean) {
    if (!trail) return
    const section = selected
    visiting = false
    trail.highlight(section)
    orbit.show(section ? () => sectionView(section) : wholeTrail, animate)
  }

  function applyLevels() {
    const usable = scored && scored.levels.length === trek?.samples.length
    trail?.setLevels(usable ? scored!.levels : null)
    stage!.invalidate()
  }

  function loadImage(): Promise<void> {
    if (!trek || !terrain) return Promise.resolve()
    const target = terrain
    const origin = trek.origin
    const wanted = layer
    return jobs.run('tiles', async (signal) => {
      const image = await loadMapImage(wanted, target.bounds, origin, signal)
      if (signal.aborted) return
      target.setImage(image, stage!.maxAnisotropy)
      mapResolution = (target.bounds.maxX - target.bounds.minX) / image.width
      stage!.setRelief(wanted)
    }, () => {
      target.setImage(null)
      stage!.setRelief(null)
      callbacks.onError?.('tiles')
    })
  }

  /** Tells where the trail and the hardest point of each section stand on screen. */
  function reportSpots() {
    if (!trail || scored?.levels.length !== trail.points.length) return callbacks.onSpots?.([], [])
    const { points } = trail
    camera.updateMatrixWorld()
    const p = new Vector3()
    const project = (point: Vector3) => {
      p.copy(point).project(camera)
      return {
        x: ((p.x + 1) / 2) * stage!.size.width, y: ((1 - p.y) / 2) * stage!.size.height,
        seen: Math.abs(p.x) <= 1 && Math.abs(p.y) <= 1 && Math.abs(p.z) <= 1,
      }
    }
    const spots = scored.sections.map(({ id, peak }) => {
      const { x, y, seen } = project(points[peak]!)
      return { id, x, y, visible: seen && isClear({ target: points[peak]!, position: camera.position }, ground) }
    })
    // Enough to know what a label would hide, even on a very long trail
    const step = Math.max(1, Math.ceil(points.length / 400))
    callbacks.onSpots?.(spots, points.filter((_, i) => i % step === 0).map(project).filter((q) => q.seen))
  }

  // Picking
  let press: { x: number; y: number; id: number } | null = null
  function sectionUnder(event: { clientX: number; clientY: number }, tolerance?: number) {
    if (!trail || !scored || scored.levels.length !== trail.points.length) return null
    const box = canvas.getBoundingClientRect()
    return nearestSection(
      scored.sections, trail.points, camera, stage!.size, event.clientX - box.left, event.clientY - box.top, tolerance,
    )
  }
  const onDown = (event: PointerEvent) => {
    press = event.isPrimary && event.button === 0 ? { x: event.clientX, y: event.clientY, id: event.pointerId } : null
  }
  const onMove = (event: PointerEvent) => {
    if (press && Math.hypot(event.clientX - press.x, event.clientY - press.y) > DRAG) press = null
    if (!event.buttons && event.pointerType !== 'touch') canvas.style.cursor = sectionUnder(event) ? 'pointer' : 'grab'
  }
  const onUp = (event: PointerEvent) => {
    const isClick = press?.id === event.pointerId
    press = null
    const under = isClick ? sectionUnder(event) : null
    if (under) callbacks.onSelect?.(under.section.id)
  }
  const onCancel = () => { press = null }
  canvas.addEventListener('pointerdown', onDown)
  canvas.addEventListener('pointermove', onMove)
  canvas.addEventListener('pointerup', onUp)
  canvas.addEventListener('pointercancel', onCancel)

  stage.onFrame = (dt) => {
    detail.schedule()
    const moving = orbit.update(dt)
    equipment?.update()
    icons.refresh()
    altitudes.update()
    reportSpots()
    return moving
  }
  stage.onResize = () => {
    // The window may have moved to a screen with another pixel density
    if (contours.value) contours.value = stage.renderer.getPixelRatio()
    dot.resize()
    for (const { marker } of ends) marker.resize()
    orbit.resize()
    equipment?.resize()
    equipment?.update()
    icons.refresh()
  }

  return {
    async setTrek(next) {
      jobs.cancelAll()
      clear()
      trek = next
      selected = null
      if (!next) return
      const size = longestSide(next.bounds)
      const { bounds, cell } = overviewArea(next)

      const build = () => {
        equipment = createEquipment(stage, next)
        layTrail(cell)
        orbit.setArea(bounds, ground, 80)
        const final = trail!.points.length - 1
        const first = trail!.points[0]!
        const last = trail!.points[final]!
        // A loop gets one shared marker instead of two on top of each other.
        const loop = first.distanceTo(last) < Math.max(40, size * 0.02)
        for (const [kind, index] of loop ? [['loop', 0] as const] : [['end', final] as const, ['start', 0] as const]) {
          const marker = createMarker(stage, kind)
          marker.place(trail!.points[index]!)
          ends.push({ marker, index })
        }
        showSelection(false)
      }

      await jobs.run('terrain', async (signal) => {
        const grid = await elevation.grid(bounds, next.origin, cell, signal)
        if (signal.aborted) return
        terrain = createTerrain(grid, { skirt: true, cuttable: true, contours })
        scene.add(terrain.object)
        stage.setRelief(null)
        build()
        await loadImage()
      }, () => {
        // Without terrain the trail alone still shows its shape.
        if (!trail) build()
        callbacks.onError?.('terrain')
      })
    },
    setLevels(next) {
      scored = next
      applyLevels()
    },
    setLayer(next) {
      if (next === layer) return Promise.resolve()
      layer = next
      // Two different maps side by side would be confusing
      if (detail.drop()) layTrail(10)
      mapResolution = Infinity
      return loadImage()
    },
    setContours(shown) {
      contours.value = shown ? stage.renderer.getPixelRatio() : 0
      altitudes.show(shown)
    },
    select(section) {
      const same = section?.id === selected?.id && !visiting
      selected = section
      // Settings may refresh the section object: keep the camera the person chose.
      if (same) trail?.highlight(section)
      else showSelection(true)
      stage.invalidate()
    },
    visit(from, to) {
      if (!trail) return
      visiting = true
      // Kept from the current view, so that the person does not lose their bearings
      const side = { x: camera.position.x - orbit.controls.target.x, y: orbit.controls.target.z - camera.position.z }
      orbit.show(() => (from === to ? pointView(from) : stretchView(from, to, side)), true)
    },
    hover(index) {
      hovered = index
      placeDot()
      stage.invalidate()
    },
    aim(clientX, clientY) {
      const under = sectionUnder({ clientX, clientY }, AIM)
      return under && { id: under.section.id, sample: under.sample }
    },
    setInsets: (top, bottom) => stage.setInsets(top, bottom),
    capture: () => stage.capture(),
    dispose() {
      jobs.cancelAll()
      icons.dispose()
      canvas.removeEventListener('pointerdown', onDown)
      canvas.removeEventListener('pointermove', onMove)
      canvas.removeEventListener('pointerup', onUp)
      canvas.removeEventListener('pointercancel', onCancel)
      clear()
      altitudes.dispose()
      dot.dispose()
      trailStyle.dispose()
      orbit.dispose()
      stage.dispose()
    },
  }
}

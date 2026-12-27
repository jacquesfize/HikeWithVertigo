import { Vector3 } from 'three'
import { longestSide, padBounds } from '@/core/geo'
import type { MapLayer, OverviewScene, SceneCallbacks, ScoredTrek, Section, TrekAnalysis } from '@/core/types'
import { elevation } from '@/services/elevation'
import { loadMapImage } from '@/services/tiles'
import { createOrbit, dropDirection, frameView, toWorld, type View } from './camera'
import { createDetail } from './detail'
import { createJobs } from './jobs'
import { createMarker, type Marker } from './markers'
import { nearestSection } from './pick'
import { createStage } from './stage'
import { createTerrain, type HeightAt, type Terrain } from './terrain'
import { createTrail, createTrailStyle, type Trail } from './trail'

const GRID_SIDE = 340
/** A press that moves further than this is a drag, pixels. */
const DRAG = 6

export function createOverviewScene(host: HTMLElement, callbacks: SceneCallbacks = {}): OverviewScene {
  const stage = createStage(host, () => callbacks.onError?.('webgl'))
  if (!stage) {
    queueMicrotask(() => callbacks.onError?.('webgl'))
    return {
      setTrek: async () => {}, setLevels() {}, setLayer: async () => {}, select() {}, hover() {},
      capture: async () => new Blob([], { type: 'image/png' }), dispose() {},
    }
  }

  const { scene, canvas, camera } = stage
  const orbit = createOrbit(stage)
  scene.fog = orbit.fog
  const jobs = createJobs((loading) => callbacks.onLoading?.(loading))
  const dot = createMarker(stage, 'dot')
  const trailStyle = createTrailStyle()

  let trek: TrekAnalysis | null = null
  let scored: ScoredTrek | null = null
  let selected: Section | null = null
  let layer: MapLayer = 'ign'
  let terrain: Terrain | null = null
  let trail: Trail | null = null
  let ends: { marker: Marker; index: number }[] = []
  let hovered: number | null = null
  /** Metres per pixel of the overview image; Infinity until it is loaded. */
  let mapResolution = Infinity

  const coarse: HeightAt = (x, y) => terrain?.heightAt(x, y) ?? NaN
  const detail = createDetail(
    stage, orbit.controls.target, coarse,
    () => (trek && terrain && mapResolution < Infinity ? { terrain, origin: trek.origin, layer, resolution: mapResolution } : null),
    (cell) => layTrail(Math.max(2, cell)),
  )
  const ground = detail.heightAt

  const placeDot = () => dot.place(hovered === null ? null : trail?.points[hovered] ?? null)

  /** Lays the trail and its markers on the current ground. */
  function layTrail(step: number) {
    trail?.dispose()
    trail = createTrail(trek!.samples, ground, trailStyle, step)
    scene.add(trail.object)
    for (const { marker, index } of ends) marker.place(trail.points[index]!)
    placeDot()
    applyLevels()
    trail.highlight(selected)
  }

  function clear() {
    detail.drop()
    terrain?.dispose()
    trail?.dispose()
    for (const { marker } of ends) marker.dispose()
    terrain = trail = null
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
      from: { x: 0, y: -1 }, elevation: 48, minDistance: 300, heightAt: () => NaN, margin: 1.2,
    })
  }

  function sectionView(section: Section): View {
    const points = trail!.points.slice(section.start, section.end + 1)
    const target = points.reduce((sum, p) => sum.add(p), new Vector3()).divideScalar(points.length)
    return frameView(camera, {
      points, target, from: dropDirection(trek!, section, ground), elevation: 34, minDistance: 550, heightAt: ground, margin: 1.5,
    })
  }

  function showSelection(animate: boolean) {
    if (!trail) return
    const section = selected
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

  // Picking
  let press: { x: number; y: number; id: number } | null = null
  function sectionUnder(event: PointerEvent): Section | null {
    if (!trail || !scored || scored.levels.length !== trail.points.length) return null
    const box = canvas.getBoundingClientRect()
    return nearestSection(
      scored.sections, trail.points, camera, stage!.size, event.clientX - box.left, event.clientY - box.top,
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
    const section = isClick ? sectionUnder(event) : null
    if (section) callbacks.onSelect?.(section.id)
  }
  const onCancel = () => { press = null }
  canvas.addEventListener('pointerdown', onDown)
  canvas.addEventListener('pointermove', onMove)
  canvas.addEventListener('pointerup', onUp)
  canvas.addEventListener('pointercancel', onCancel)

  stage.onFrame = (dt) => {
    detail.schedule()
    return orbit.update(dt)
  }
  stage.onResize = () => {
    dot.resize()
    for (const { marker } of ends) marker.resize()
    orbit.resize()
  }

  return {
    async setTrek(next) {
      jobs.cancelAll()
      clear()
      trek = next
      selected = null
      if (!next) return
      const size = longestSide(next.bounds)
      const bounds = padBounds(next.bounds, Math.min(Math.max(size * 0.15, 300), 1500))
      const cell = Math.max(longestSide(bounds) / GRID_SIDE, 4)

      const build = () => {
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
        terrain = createTerrain(grid, { skirt: true, cuttable: true })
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
    select(section) {
      const same = section?.id === selected?.id
      selected = section
      // Settings may refresh the section object: keep the camera the person chose.
      if (same) trail?.highlight(section)
      else showSelection(true)
      stage.invalidate()
    },
    hover(index) {
      hovered = index
      placeDot()
      stage.invalidate()
    },
    capture: () => stage.capture(),
    dispose() {
      jobs.cancelAll()
      canvas.removeEventListener('pointerdown', onDown)
      canvas.removeEventListener('pointermove', onMove)
      canvas.removeEventListener('pointerup', onUp)
      canvas.removeEventListener('pointercancel', onCancel)
      clear()
      dot.dispose()
      trailStyle.dispose()
      orbit.dispose()
      stage.dispose()
    },
  }
}

import { Vector3 } from 'three'
import { padBounds } from '@/core/geo'
import type { MapLayer, OverviewScene, SceneCallbacks, ScoredTrek, Section, TrekAnalysis } from '@/core/types'
import { elevation } from '@/services/elevation'
import { loadMapImage } from '@/services/tiles'
import { createOrbit, dropDirection, frameView, toWorld, type View } from './camera'
import { createJobs } from './jobs'
import { createMarker, type Marker } from './markers'
import { nearestSection } from './pick'
import { createStage } from './stage'
import { createTerrain, type HeightAt, type Terrain } from './terrain'
import { createTrail, type Trail } from './trail'

const GRID_SIDE = 340
const MAP_PIXELS = 2048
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

  let trek: TrekAnalysis | null = null
  let scored: ScoredTrek | null = null
  let selected: Section | null = null
  let layer: MapLayer = 'ign'
  let terrain: Terrain | null = null
  let trail: Trail | null = null
  let ends: Marker[] = []

  const ground: HeightAt = (x, y) => terrain?.heightAt(x, y) ?? NaN

  function clear() {
    terrain?.dispose()
    trail?.dispose()
    for (const m of ends) m.dispose()
    terrain = trail = null
    ends = []
    dot.place(null)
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
      const image = await loadMapImage(wanted, target.bounds, origin, MAP_PIXELS, signal)
      if (signal.aborted) return
      target.setImage(image, stage!.renderer.capabilities.getMaxAnisotropy())
      stage!.setRelief(wanted === 'photo' ? 0.35 : 0.5)
    }, () => {
      target.setImage(null)
      stage!.setRelief(0.75)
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

  stage.onFrame = (dt) => orbit.update(dt)
  stage.onResize = () => {
    dot.resize()
    for (const m of ends) m.resize()
    orbit.resize()
  }

  return {
    async setTrek(next) {
      jobs.cancelAll()
      clear()
      trek = next
      selected = null
      if (!next) return
      const size = Math.max(next.bounds.maxX - next.bounds.minX, next.bounds.maxY - next.bounds.minY)
      const bounds = padBounds(next.bounds, Math.min(Math.max(size * 0.15, 300), 1500))
      const side = Math.max(bounds.maxX - bounds.minX, bounds.maxY - bounds.minY)
      const cell = Math.max(side / GRID_SIDE, 4)

      const build = () => {
        trail = createTrail(next.samples, ground, cell)
        scene.add(trail.object)
        orbit.setArea(bounds, ground, 120)
        const first = trail.points[0]!
        const last = trail.points[trail.points.length - 1]!
        // A loop gets one shared marker instead of two on top of each other.
        const loop = first.distanceTo(last) < Math.max(40, size * 0.02)
        for (const [kind, point] of loop ? [['loop', first] as const] : [['end', last] as const, ['start', first] as const]) {
          const marker = createMarker(stage, kind)
          marker.place(point)
          ends.push(marker)
        }
        applyLevels()
        showSelection(false)
      }

      await jobs.run('terrain', async (signal) => {
        const grid = await elevation.grid(bounds, next.origin, cell, signal)
        if (signal.aborted) return
        terrain = createTerrain(grid, { skirt: true })
        scene.add(terrain.object)
        stage.setRelief(0.75)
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
      dot.place(index === null ? null : trail?.points[index] ?? null)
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
      orbit.dispose()
      stage.dispose()
    },
  }
}

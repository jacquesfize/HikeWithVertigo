import { PerspectiveCamera, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { fixtureTrek } from '@/dev/fixture'
import type { HeightGrid } from '@/core/types'
import { dropDirection, frameView, toWorld } from './camera'
import { nearestSection } from './pick'
import { padBounds } from '@/core/geo'
import { allAreas, sectionArea, stretchArea } from './areas'
import { createTerrain, sampleHeight } from './terrain'
import { createWalkPath, EYE_HEIGHT, goesOn, smoothAbove, walkReach } from './walk'

const plane: HeightGrid = {
  bounds: { minX: 0, minY: 0, maxX: 40, maxY: 40 }, width: 4, height: 4, source: 'ign',
  // Rises 1 m per metre to the north; row 0 is north.
  data: Float32Array.from({ length: 16 }, (_, i) => 35 - Math.floor(i / 4) * 10),
}
const everywhere = { minX: -1e5, minY: -1e5, maxX: 1e5, maxY: 1e5 }

describe('terrain', () => {
  it('interpolates heights with north up', () => {
    expect(sampleHeight(plane, 20, 20)).toBeCloseTo(20)
    expect(sampleHeight(plane, 12, 30)).toBeCloseTo(30)
    expect(sampleHeight(plane, 41, 20)).toBeNaN()
  })

  it('leaves out triangles touching unknown heights', () => {
    const data = plane.data.slice()
    data[5] = NaN
    const terrain = createTerrain({ ...plane, data })
    const geometry = (terrain.object.children[0] as import('three').Mesh).geometry
    expect(geometry.index!.array).not.toContain(5)
    for (const name of ['position', 'normal', 'color']) {
      expect([...geometry.getAttribute(name).array].every(Number.isFinite)).toBe(true)
    }
    expect(sampleHeight({ ...plane, data }, 15, 25)).toBeNaN()
  })

  it('refuses a grid without any height', () => {
    expect(() => createTerrain({ ...plane, data: new Float32Array(16).fill(NaN) })).toThrow()
  })
})

describe('camera', () => {
  const { trek, scored } = fixtureTrek()

  it('looks from the drop side', () => {
    // The fixture walks east around sample 135 and drops on the right: south.
    const direction = dropDirection(trek, scored.sections[0]!, () => 0)
    expect(direction.y).toBeLessThan(-0.5)
    const left = dropDirection(trek, { ...scored.sections[0]!, side: 'left' }, () => NaN)
    expect(left.y).toBeGreaterThan(0.5)
    // A cliff straight ahead, to the east, turns the view towards it.
    const ahead = dropDirection(trek, scored.sections[0]!, (x) => -x)
    expect(ahead.x).toBeGreaterThan(0.7)
  })

  it('frames every point and rises above an obstacle', () => {
    const camera = new PerspectiveCamera(40, 1.6)
    const points = [toWorld(-300, -50, 100), toWorld(300, 80, 160), toWorld(0, 0, 120)]
    const options = { points, target: points[2]!, from: { x: 0, y: -1 }, elevation: 20, minDistance: 50 }
    const view = frameView(camera, { ...options, heightAt: () => 0 })
    camera.position.copy(view.position)
    camera.lookAt(view.target)
    camera.updateMatrixWorld()
    for (const p of points) {
      const v = p.clone().project(camera)
      expect(Math.max(Math.abs(v.x), Math.abs(v.y))).toBeLessThan(1)
    }
    const hill = frameView(camera, { ...options, heightAt: (_, y) => (y < -100 && y > -200 ? 230 : 0) })
    expect(hill.position.y).toBeGreaterThan(view.position.y)
  })

  it('picks the section close to the pointer only', () => {
    const points = trek.samples.map((s) => toWorld(s.x, s.y, s.ele))
    const camera = new PerspectiveCamera(40, 1, 1, 1e5)
    const peak = points[135]!
    camera.position.copy(peak).add(new Vector3(0, 1500, 1500))
    camera.lookAt(peak)
    const size = { width: 600, height: 600 }
    expect(nearestSection(scored.sections, points, camera, size, 300, 308)?.section.id).toBe('120-150')
    const { sample } = nearestSection(scored.sections, points, camera, size, 300, 308)!
    expect(sample).toBeGreaterThanOrEqual(120)
    expect(sample).toBeLessThanOrEqual(150)
    expect(nearestSection(scored.sections, points, camera, size, 300, 400)).toBeNull()
  })
})

describe('section preview', () => {
  const { trek, scored } = fixtureTrek()

  it('limits the box of a very long section around its worst point', () => {
    const box = sectionArea(trek, { ...scored.sections[0]!, start: 0, end: 300, peak: 290 }).bounds
    expect(box.maxX - box.minX).toBe(1000)
    expect(box.maxX).toBeGreaterThan(trek.samples[290]!.x)
  })

  it('smooths without going under the ground', () => {
    const rough = Float64Array.from({ length: 200 }, (_, i) => i * 0.5 + (i > 90 && i < 95 ? 6 : 0) + Math.sin(i * 2))
    const smooth = smoothAbove(rough, 8)
    smooth.forEach((v, i) => expect(v).toBeGreaterThanOrEqual(rough[i]! - 1e-9))
  })

  it('walks at eye height, facing the walking direction', () => {
    const path = createWalkPath(trek.samples, 135, everywhere, () => 1500)!
    expect([path.from, path.to]).toEqual([0, 3000])
    const pose = path.at(1350)
    expect(pose.eye).toBeCloseTo(1500 + EYE_HEIGHT)
    // Eastwards.
    expect(Math.sin(pose.heading)).toBeGreaterThan(0.7)
  })
})

describe('walking past a section', () => {
  const { samples } = fixtureTrek().trek

  it('reaches the end of the trail block after block, with room to load the next one', () => {
    let at = 150
    for (let blocks = 0; goesOn(samples, at, 1); blocks++) {
      expect(blocks).toBeLessThan(20)
      const [first, last] = walkReach(samples, at, padBounds(stretchArea(samples[at]!).bounds, -20))
      // The walker is up to 120 m behind the point the block is centred on
      expect(samples[at]!.dist - samples[first]!.dist).toBeGreaterThan(120)
      expect(last).toBeGreaterThan(at)
      at = last
    }
    expect(at).toBe(samples.length - 1)
  })

  it('stops where the recording has a gap', () => {
    const cut = samples.map((s, i) => ({ ...s, segment: i < 100 ? 0 : 1 }))
    expect(walkReach(cut, 120, everywhere)).toEqual([100, 300])
    expect(goesOn(cut, 100, -1)).toBe(false)
  })
})

it('saves each area once, however many settings find the same section', () => {
  const { trek, scored } = fixtureTrek()
  const [first, second] = scored.sections
  // The overview, then each section with its distant landscape
  expect(allAreas(trek, [first!, second!, { ...first! }])).toHaveLength(5)
})

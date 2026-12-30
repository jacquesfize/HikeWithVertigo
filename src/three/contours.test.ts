import { PerspectiveCamera } from 'three'
import { expect, it } from 'vitest'
import { findContourSpots } from './contours'

const size = { width: 1000, height: 700 }
/** A plain slope rising to the north, 1 m every 2 m, seen from the south. */
const slope = (_: number, y: number) => 1000 + y / 2
function look(distance: number, trail: { x: number; y: number }[] = [], ground = slope) {
  const camera = new PerspectiveCamera(40, size.width / size.height, 1, 20000)
  camera.position.set(0, 1000 + distance * 0.7, distance * 0.7)
  camera.lookAt(0, 1000, 0)
  return findContourSpots(camera, size, distance * 4, ground, trail)
}

it('writes the altitude of the line it stands on', () => {
  const spots = look(1500)
  expect(spots.length).toBeGreaterThan(3)
  for (const { level, position, along } of spots) {
    expect(slope(position.x, -position.z)).toBeCloseTo(level, 0)
    expect(slope(along.x, -along.z)).toBeCloseTo(level, 0)
  }
})
it('writes every 50 m from afar and every 10 m up close', () => {
  expect(look(3000).every((s) => s.level % 50 === 0)).toBe(true)
  const near = look(200)
  expect(near.every((s) => s.level % 10 === 0)).toBe(true)
  expect(near.some((s) => s.level % 50 !== 0)).toBe(true)
})
it('writes nothing on flat or unknown ground, nor over the trail', () => {
  expect(look(1500, [], () => 1003)).toEqual([])
  expect(look(1500, [], () => NaN)).toEqual([])
  const trail = Array.from({ length: 5000 }, (_, i) => ({ x: (i % 100) * 10, y: Math.floor(i / 100) * 14 }))
  expect(look(1500, trail)).toEqual([])
})

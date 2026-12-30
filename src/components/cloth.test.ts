import { expect, it } from 'vitest'
import { createCloth } from './cloth'

const frames = (n: number, frame: (i: number) => void) => { for (let i = 1; i <= n; i++) frame(i) }

it('hangs straight at rest', () => {
  const cloth = createCloth(40, 40, 100, 100)
  frames(120, () => cloth.move(100, 100, 1 / 60))
  const foot = cloth.at(0.5, 1)
  expect(foot.x).toBeCloseTo(120, 0)
  expect(Math.abs(foot.y - 140)).toBeLessThan(4)
})
it('trails behind the hand, then comes back under it', () => {
  const cloth = createCloth(40, 40, 0, 0)
  frames(12, (i) => cloth.move(i * 15, 0, 1 / 60))
  expect(cloth.at(0.5, 0).x).toBeCloseTo(200)
  expect(cloth.at(0.5, 1).x).toBeLessThan(190)
  frames(240, () => cloth.move(180, 0, 1 / 60))
  expect(Math.abs(cloth.at(0.5, 1).x - 200)).toBeLessThan(1)
})
it('keeps its size after a violent move', () => {
  const cloth = createCloth(40, 40, 0, 0)
  frames(60, (i) => cloth.move(i % 2 ? 900 : 0, i % 3 ? 600 : 0, 1 / 60))
  frames(240, () => cloth.move(500, 500, 1 / 60))
  const [head, foot] = [cloth.at(0.5, 0), cloth.at(0.5, 1)]
  expect(foot.y - head.y).toBeGreaterThan(35)
  expect(foot.y - head.y).toBeLessThan(45)
})

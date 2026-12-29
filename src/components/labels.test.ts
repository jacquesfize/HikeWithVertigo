import { expect, it } from 'vitest'
import { placeLabels, type LabelItem } from './labels'

const area = { left: 0, top: 0, right: 400, bottom: 300 }
const label = (id: string, x: number, y: number, pinned = false): LabelItem => ({ id, x, y, width: 120, height: 40, pinned })

it('keeps every label inside the free part of the map and apart from the others', () => {
  const placed = placeLabels([label('a', 200, 150), label('b', 205, 150), label('c', 210, 155), label('d', 395, 5), label('e', 200, 152)], area)
  const boxes = [...placed.values()]
  expect(boxes.length).toBe(5)
  for (const [i, a] of boxes.entries()) {
    expect(a.x >= 0 && a.y >= 0 && a.x + a.width <= 400 && a.y + a.height <= 300).toBe(true)
    for (const b of boxes.slice(i + 1)) {
      expect(a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y).toBe(true)
    }
  }
})
it('shrinks a label to its number before giving it up', () => {
  const placed = placeLabels([label('a', 65, 64), label('b', 65, 64)], { left: 0, top: 0, right: 130, bottom: 100 })
  expect(placed.get('a')!.compact).toBe(false)
  expect(placed.get('b')!.compact).toBe(true)
})
it('always shows the chosen section, pushed back inside when needed', () => {
  expect(placeLabels([label('a', -500, 900, true)], area).get('a')).toMatchObject({ x: 0, y: 260, compact: false })
})
it('leaves the trail visible when there is room elsewhere', () => {
  const trail = Array.from({ length: 20 }, (_, i) => ({ x: 200, y: 150 - i * 7 }))
  const box = placeLabels([label('a', 200, 150)], area, trail).get('a')!
  expect(trail.some((p) => p.x > box.x && p.x < box.x + box.width && p.y > box.y && p.y < box.y + box.height)).toBe(false)
})

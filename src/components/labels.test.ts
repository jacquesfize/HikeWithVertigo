import { expect, it } from 'vitest'
import type { Level } from '@/core/types'
import { groupMarks, layoutLabels, placeLabels, type LabelItem, type Mark } from './labels'

const area = { left: 0, top: 0, right: 400, bottom: 300 }
const label = (id: string, x: number, y: number, pinned = false): LabelItem =>
  ({ id, x, y, full: { width: 120, height: 40 }, short: { width: 40, height: 26 }, pinned })
const mark = (n: number, x: number, y: number, level: Level = 2, selected = false): Mark =>
  ({ id: `s${n}`, n, x, y, level, score: level * 20 + 10, selected, full: { width: 120, height: 26 } })
const numbers = (marks: Mark[]) => groupMarks(marks).map((g) => g.marks.map((m) => m.n))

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
it('shortens a label before giving it up', () => {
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

it('groups neighbours on screen, and separates them once zoomed in', () => {
  const at = (zoom: number) => [mark(1, 0, 0), mark(2, 20 * zoom, 0), mark(3, 30 * zoom, 0), mark(4, 200 * zoom, 0)]
  expect(numbers(at(1))).toEqual([[1, 2, 3], [4]])
  expect(numbers(at(6))).toEqual([[1], [2], [3], [4]])
})
it('shows the hardest level of a group, at the place of that section', () => {
  expect(groupMarks([mark(1, 0, 0, 1), mark(2, 10, 5, 4), mark(3, 20, 0, 2)])).toMatchObject([{ level: 4, x: 10, y: 5 }])
})
it('never groups the chosen section, nor over one that is hidden', () => {
  expect(numbers([mark(1, 0, 0), mark(2, 5, 0, 2, true), mark(3, 10, 0), mark(5, 15, 0), mark(6, 20, 0)])).toEqual([[1], [2], [3], [5, 6]])
})
it('writes only the hardest sections in full, and loses none in a crowd', () => {
  const marks = Array.from({ length: 26 }, (_, i) => mark(i + 1, 200 + 150 * Math.cos(i / 4), 150 + 100 * Math.sin(i / 4), (i % 4 + 1) as Level, i === 0))
  const labels = layoutLabels(marks, area, [], 2, () => ({ width: 60, height: 26 }))
  expect(labels.flatMap((l) => l.group.marks).length).toBe(26)
  expect(labels.filter((l) => !l.box.compact).length).toBeLessThanOrEqual(3)
  expect(labels.find((l) => l.group.selected)!.box.compact).toBe(false)
})
it('labels nothing hidden under a panel, except the chosen section', () => {
  const labels = layoutLabels([mark(1, 200, -20), mark(2, 200, 150), mark(3, 200, 340, 2, true)], area, [], 2, () => ({ width: 60, height: 26 }))
  expect(labels.flatMap((l) => l.group.marks.map((m) => m.n)).sort()).toEqual([2, 3])
})
it('never runs the line of a label behind another one', () => {
  const wide = { ...label('a', 200, 150, true), full: { width: 390, height: 60 } }
  // Room is left only above the first label, out of reach for a place below it
  const placed = placeLabels([wide, label('b', 200, 140)], { ...area, bottom: 165 })
  expect(placed.get('a')).toMatchObject({ y: 68 })
  expect(placed.has('b')).toBe(false)
})
it('keeps the other labels when one section can find no place at all', () => {
  const marks = [mark(1, 60, 60), { ...mark(2, 200, 150), full: { width: 900, height: 900 } }, mark(3, 340, 60)]
  const labels = layoutLabels(marks, area, [], 0, (g) => (g.marks.some((m) => m.n === 2) ? { width: 900, height: 900 } : { width: 60, height: 26 }))
  expect(labels.map((l) => l.group.marks[0]!.n).sort()).toEqual([1, 3])
})
it('keeps labels away from the map buttons in the corner', () => {
  const taken = { x: 350, y: 0, width: 50, height: 140 }
  const box = placeLabels([label('a', 370, 100)], { ...area, taken }).get('a')!
  expect(box.x + box.width <= taken.x || box.y >= taken.y + taken.height).toBe(true)
})

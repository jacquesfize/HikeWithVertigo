import type { Level } from '@/core/types'

/** Places the labels of the sections over the 3D map, so that none hides another. */
export interface LabelItem {
  id: string
  x: number
  y: number
  /** Size of the full label; null when only the short one may be shown. */
  full: { width: number; height: number } | null
  short: { width: number; height: number }
  /** Always shown in full. */
  pinned: boolean
}
export interface PlacedLabel { x: number; y: number; width: number; height: number; compact: boolean }
export interface LabelArea {
  left: number
  top: number
  right: number
  bottom: number
  /** Corner of the area covered by the map buttons. */
  taken?: { x: number; y: number; width: number; height: number }
}

/** Free space between two labels, and between a label and its place, pixels. */
const AIR = 4
const STEM = 22
/** Sections closer than this on screen share one label. */
const NEAR = 44

type Box = Omit<PlacedLabel, 'compact'>
const overlap = (a: Box, b: Box) =>
  a.x < b.x + b.width + AIR && b.x < a.x + a.width + AIR && a.y < b.y + b.height + AIR && b.y < a.y + a.height + AIR
/** True when the line from a place to its label runs behind another label: it would seem to belong to that one. */
function crosses(from: { x: number; y: number }, to: Box, other: Box): boolean {
  const within = (x: number, y: number) => x > other.x && x < other.x + other.width && y > other.y && y < other.y + other.height
  // A place already hidden by that label has no other way out
  if (within(from.x, from.y)) return false
  const end = { x: clamp(from.x, to.x, to.x + to.width), y: clamp(from.y, to.y, to.y + to.height) }
  return Array.from({ length: 13 }, (_, k) => k / 12).some((t) => within(from.x + (end.x - from.x) * t, from.y + (end.y - from.y) * t))
}
const clamp = (v: number, low: number, high: number) => Math.max(low, Math.min(v, high))

/** One section as seen on screen. */
export interface Mark { id: string; /** Its number, from 1. */ n: number; x: number; y: number; level: Level; score: number; selected: boolean; full: { width: number; height: number } }
/** Sections following each other that share one label; most often a single one. */
export interface Group { id: string; marks: Mark[]; x: number; y: number; level: Level; score: number; selected: boolean }

/** Size on screen of two groups put together; Infinity when they must stay apart. */
function joinedSize(a: Mark[] | undefined, b: Mark[] | undefined): number {
  // Never the chosen section, nor across a missing number: "4 to 8" must really stand for all five
  if (!a || !b || a[0]!.selected || b[0]!.selected || b[0]!.n !== a.at(-1)!.n + 1) return Infinity
  const xs = [...a, ...b].map((m) => m.x)
  const ys = [...a, ...b].map((m) => m.y)
  return Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys))
}

function describe(marks: Mark[]): Group {
  // The hardest section speaks for the group: it must never look easier than it is
  const worst = marks.reduce((a, b) => (b.score > a.score ? b : a))
  return {
    id: marks.map((m) => m.id).join('+'), marks, x: worst.x, y: worst.y,
    level: Math.max(...marks.map((m) => m.level)) as Level, score: worst.score, selected: worst.selected,
  }
}

/** Joins sections that follow each other and are close on screen, the closest first. */
export function groupMarks(marks: Mark[]): Group[] {
  const lists = [...marks].sort((a, b) => a.n - b.n).map((m) => [m])
  for (;;) {
    const sizes = lists.map((list, i) => joinedSize(list, lists[i + 1]))
    const least = Math.min(...sizes)
    if (!(least <= NEAR)) return lists.map(describe)
    const i = sizes.indexOf(least)
    lists.splice(i, 2, [...lists[i]!, ...lists[i + 1]!])
  }
}

/**
 * Labels for all sections. One that finds no place joins its closest neighbour, so that no section is
 * lost in a crowd. Only the `details` hardest are written in full.
 */
export function layoutLabels(
  marks: Mark[], area: LabelArea, trail: { x: number; y: number }[], details: number, shortSize: (g: Group) => { width: number; height: number },
): { group: Group; box: PlacedLabel }[] {
  // In the order of the trail. Places under a panel are not in view: their labels would point at nothing
  const groups = groupMarks(marks.filter((m) => m.selected || (m.x >= area.left && m.x <= area.right && m.y >= area.top && m.y <= area.bottom)))
  // Joining does not always help: the layout that shows the most sections is kept
  let best: { group: Group; box: PlacedLabel }[] = []
  let most = -1
  for (;;) {
    const ranked = [...groups].sort((a, b) => Number(b.selected) - Number(a.selected) || b.score - a.score)
    let left = details
    const placed = placeLabels(ranked.map((g) => ({
      id: g.id, x: g.x, y: g.y, pinned: g.selected, short: shortSize(g),
      full: g.selected || (g.marks.length === 1 && left-- > 0) ? g.marks[0]!.full : null,
    })), area, trail)
    const shown = ranked.flatMap((group) => {
      const box = placed.get(group.id)
      return box ? [{ group, box }] : []
    })
    const count = shown.reduce((sum, l) => sum + l.group.marks.length, 0)
    if (count > most) {
      best = shown
      most = count
    }
    // Pairs to join: those with a group left out, the closest first
    const sizes = groups.map((g, i) => {
      const next = groups[i + 1]
      return next && !(placed.has(g.id) && placed.has(next.id)) ? joinedSize(g.marks, next.marks) : Infinity
    })
    const least = Math.min(...sizes)
    if (!(least < Infinity)) return best
    const i = sizes.indexOf(least)
    groups.splice(i, 2, describe([...groups[i]!.marks, ...groups[i + 1]!.marks]))
  }
}

/**
 * Items come most important first. Each takes the free place that hides the least of the trail, given as
 * points. Without room a label takes its short form, then disappears.
 */
export function placeLabels(items: LabelItem[], area: LabelArea, trail: { x: number; y: number }[] = []): Map<string, PlacedLabel> {
  const placed = new Map<string, PlacedLabel>()
  for (const item of items) {
    const sizes = [
      ...(item.full ? [{ ...item.full, compact: false }] : []),
      ...(item.pinned ? [] : [{ ...item.short, compact: true }]),
    ]
    const inside = (b: Box) => b.x >= area.left && b.y >= area.top && b.x + b.width <= area.right && b.y + b.height <= area.bottom
      && !(area.taken && overlap(area.taken, b))
    const hidden = (b: Box) => trail.filter((p) => p.x > b.x && p.x < b.x + b.width && p.y > b.y && p.y < b.y + b.height).length
    const [best] = sizes
      .flatMap(({ compact, ...size }) => spots(item, size).map((b) => ({ ...b, compact })))
      .filter((b) => inside(b) && ![...placed.values()].some((p) => overlap(p, b) || crosses(item, b, p)))
      .map((label) => ({ label, cost: hidden(label) }))
      // The sort is stable: equal places keep their order, full labels first
      .sort((x, y) => x.cost - y.cost)
    if (best) placed.set(item.id, best.label)
    else if (item.pinned && item.full) placed.set(item.id, { ...keepInside({ ...spots(item, item.full)[0]! }, area), compact: false })
  }
  return placed
}

/** Pushes a box back inside the area. */
export const keepInside = (b: Box, area: LabelArea): Box =>
  ({ ...b, x: clamp(b.x, area.left, area.right - b.width), y: clamp(b.y, area.top, area.bottom - b.height) })

/** Above first, where a label hides sky or the slope behind rather than the void below. */
function spots({ x, y }: { x: number; y: number }, { width, height }: { width: number; height: number }): Box[] {
  const middle = y - height / 2
  return [STEM, STEM * 3, STEM * 5].flatMap((stem) => {
    const up = y - stem - height
    const down = y + stem
    return [
      [x - width / 2, up], [x + STEM / 2, up], [x - STEM / 2 - width, up],
      [x + stem, middle], [x - stem - width, middle], [x - width / 2, down], [x + STEM / 2, down], [x - STEM / 2 - width, down],
    ]
  }).map(([left, top]) => ({ x: left!, y: top!, width, height }))
}

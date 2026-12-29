/** Places the labels of the sections over the 3D map, so that none hides another. */
export interface LabelItem { id: string; x: number; y: number; width: number; height: number; /** Always shown in full. */ pinned: boolean }
export interface PlacedLabel { x: number; y: number; width: number; height: number; compact: boolean }
export interface LabelArea { left: number; top: number; right: number; bottom: number }

/** Side of a label reduced to its number, pixels. */
export const COMPACT = 26
/** Free space between two labels, and between a label and its place. */
const AIR = 4
const STEM = 22

type Box = Omit<PlacedLabel, 'compact'>
const overlap = (a: Box, b: Box) =>
  a.x < b.x + b.width + AIR && b.x < a.x + a.width + AIR && a.y < b.y + b.height + AIR && b.y < a.y + a.height + AIR
const clamp = (v: number, low: number, high: number) => Math.max(low, Math.min(v, high))

/**
 * Items come most important first. Each takes the free place that hides the least of the trail, given as
 * points. Without room a label shrinks to its number, then disappears.
 */
export function placeLabels(items: LabelItem[], area: LabelArea, trail: { x: number; y: number }[] = []): Map<string, PlacedLabel> {
  const placed = new Map<string, PlacedLabel>()
  for (const item of items) {
    const { width, height } = item
    const sizes = [{ width, height, compact: false }]
    if (!item.pinned) sizes.push({ width: COMPACT, height: COMPACT, compact: true })
    const inside = (b: Box) => b.x >= area.left && b.y >= area.top && b.x + b.width <= area.right && b.y + b.height <= area.bottom
    const hidden = (b: Box) => trail.filter((p) => p.x > b.x && p.x < b.x + b.width && p.y > b.y && p.y < b.y + b.height).length
    const [best] = sizes
      .flatMap(({ compact, ...size }) => spots(item, size).map((b) => ({ ...b, compact })))
      .filter((b) => inside(b) && ![...placed.values()].some((p) => overlap(p, b)))
      .map((label) => ({ label, cost: hidden(label) }))
      // The sort is stable: equal places keep their order, full labels first
      .sort((x, y) => x.cost - y.cost)
    if (best) placed.set(item.id, best.label)
    else if (item.pinned) {
      const first = spots(item, item)[0]!
      placed.set(item.id, {
        width, height, compact: false,
        x: clamp(first.x, area.left, area.right - width), y: clamp(first.y, area.top, area.bottom - height),
      })
    }
  }
  return placed
}

/** Above first, where a label hides sky or the slope behind rather than the void below. */
function spots({ x, y }: LabelItem, { width, height }: { width: number; height: number }): Box[] {
  const middle = y - height / 2
  return [STEM, STEM * 3].flatMap((stem) => {
    const up = y - stem - height
    const down = y + stem
    return [
      [x - width / 2, up], [x + STEM / 2, up], [x - STEM / 2 - width, up],
      [x + stem, middle], [x - stem - width, middle], [x - width / 2, down], [x + STEM / 2, down], [x - STEM / 2 - width, down],
    ]
  }).map(([left, top]) => ({ x: left!, y: top!, width, height }))
}

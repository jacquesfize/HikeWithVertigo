/**
 * A small piece of cloth held by its top edge, in pixels. Anything drawn on it follows its folds. Each knot is
 * pulled under the one above it and slowed by the air, so a wave runs down the cloth, which always ends up flat.
 */
const COLUMNS = 5
const ROWS = 7
/** Seconds between two steps, whatever the screen's refresh rate. */
const STEP = 1 / 240
/** Pull towards the place under the knot above. */
const PULL = 900
/** Slowing by the air: more trails further behind the hand and waves less. */
const AIR = 14
/** Furthest a knot goes from that place, as a share of the distance between two rows. */
const STRETCH = 0.8
/** The columns do not swing together, which folds the cloth instead of only slanting it. */
const softness = (column: number) => 1 + 0.3 * Math.sin(column * 2.1)

interface Knot { x: number; y: number; speedX: number; speedY: number }

/** Its top left corner starts at `x`, `y`. */
export function createCloth(width: number, height: number, x: number, y: number) {
  const row = height / (ROWS - 1)
  const column = width / (COLUMNS - 1)
  const knots: Knot[][] = Array.from({ length: ROWS }, (_, r) =>
    Array.from({ length: COLUMNS }, (_, c) => ({ x: x + c * column, y: y + r * row, speedX: 0, speedY: 0 })))
  const hand = { x, y }
  let late = 0

  function step(handX: number, handY: number) {
    hand.x = handX
    hand.y = handY
    knots[0]!.forEach((k, c) => {
      k.x = handX + c * column
      k.y = handY
    })
    for (let r = 1; r < ROWS; r++) {
      knots[r]!.forEach((k, c) => {
        const above = knots[r - 1]![c]!
        const pull = PULL / softness(c)
        k.speedX += ((above.x - k.x) * pull - k.speedX * AIR) * STEP
        k.speedY += ((above.y + row - k.y) * pull - k.speedY * AIR) * STEP
        k.x += k.speedX * STEP
        k.y += k.speedY * STEP
        const [dx, dy] = [k.x - above.x, k.y - above.y - row]
        const away = Math.hypot(dx, dy) / (row * STRETCH)
        if (away <= 1) return
        // Pulled along, without the speed that this jump would give
        k.x = above.x + dx / away
        k.y = above.y + row + dy / away
        k.speedX *= 0.9
        k.speedY *= 0.9
      })
    }
  }

  return {
    /** Moves the top left corner there over `seconds`. */
    move(toX: number, toY: number, seconds: number) {
      // A page left in the background must not catch up all at once
      late += Math.min(seconds, 0.05)
      const count = Math.floor(late / STEP)
      late -= count * STEP
      const from = { ...hand }
      for (let i = 1; i <= count; i++) step(from.x + ((toX - from.x) * i) / count, from.y + ((toY - from.y) * i) / count)
    },
    /** Where a point of the flat cloth is now; `u` and `v` go from 0 to 1. */
    at(u: number, v: number) {
      const c = Math.min(COLUMNS - 2, Math.max(0, Math.floor(u * (COLUMNS - 1))))
      const r = Math.min(ROWS - 2, Math.max(0, Math.floor(v * (ROWS - 1))))
      const [s, t] = [u * (COLUMNS - 1) - c, v * (ROWS - 1) - r]
      const mix = (axis: 'x' | 'y') => {
        const k = (dr: number, dc: number) => knots[r + dr]![c + dc]![axis]
        return (k(0, 0) * (1 - s) + k(0, 1) * s) * (1 - t) + (k(1, 0) * (1 - s) + k(1, 1) * s) * t
      }
      return { x: mix('x'), y: mix('y') }
    },
  }
}

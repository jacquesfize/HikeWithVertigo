<script setup lang="ts">
import { useId } from 'vue'
import { LEVEL_COLORS } from '@/core/config'
import type { Level } from '@/core/types'

/** Before any hike is open: a trail drawn as results will be, up to a ledge like the one in the logo. */
type Curve = [x0: number, y0: number, x1: number, y1: number, x2: number, y2: number, x3: number, y3: number]
const CURVES: Curve[] = [
  [0, 330, 120, 325, 200, 302, 300, 296],
  [300, 296, 400, 290, 460, 250, 540, 236],
  [540, 236, 620, 222, 660, 170, 730, 160],
  [730, 160, 753, 157, 777, 153, 800, 150],
  [800, 150, 850, 140, 880, 96, 950, 84],
  [950, 84, 987, 81, 1023, 79, 1060, 76],
]
const TRAIL = `M0 330${CURVES.map((c) => `C${c.slice(2).join(' ')}`).join('')}`
const HILL = `${TRAIL}L1074 236L1092 300C1120 330 1160 338 1200 342V420H0Z`
const clip = useId()

/**
 * From and length in hundredths of the trail, width as on the map: wider is harder.
 * The slope below it follows: `x` is its middle, `steep` how much the ground drops there, `tall` how far down.
 */
const MARKS: { level: Level; from: number; length: number; width: number; x: number; steep: number; tall: number }[] = [
  { level: 1, from: 31, length: 7, width: 7, x: 378, steep: 0.4, tall: 30 },
  { level: 2, from: 57, length: 6, width: 9, x: 644, steep: 1.1, tall: 34 },
  { level: 3, from: 77, length: 6, width: 11, x: 850, steep: 2.1, tall: 38 },
  { level: 4, from: 92, length: 7, width: 13, x: 1025, steep: 3.6, tall: 46 },
]

function bezier(t: number, a: number, b: number, c: number, d: number): number {
  const u = 1 - t
  return u * u * u * a + 3 * u * u * t * b + 3 * u * t * t * c + t * t * t * d
}

/** Finds where a rising function reaches a value. */
function solve(rising: (at: number) => number, value: number, low: number, high: number): number {
  for (let i = 0; i < 15; i++) {
    const middle = (low + high) / 2
    if (rising(middle) < value) low = middle
    else high = middle
  }
  return (low + high) / 2
}

function trailY(x: number): number {
  const [x0, y0, x1, y1, x2, y2, x3, y3] = CURVES.find((c) => x <= c[6]) ?? CURVES[CURVES.length - 1]!
  const t = solve((at) => bezier(at, x0, x1, x2, x3), x, 0, 1)
  return bezier(t, y0, y1, y2, y3)
}

/** Smooth random values from -1 to 1, always the same ones: `seed` picks another set. */
function noise(x: number, y: number, seed: number): number {
  const corner = (i: number, j: number) => {
    let n = Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(seed, 1274126177)
    n = Math.imul(n ^ (n >>> 13), 1103515245)
    return ((n ^ (n >>> 16)) >>> 0) / 2 ** 31 - 1
  }
  const ease = (t: number) => t * t * (3 - 2 * t)
  const [i, j] = [Math.floor(x), Math.floor(y)]
  const [u, v] = [ease(x - i), ease(y - j)]
  const above = corner(i, j) * (1 - u) + corner(i + 1, j) * u
  const under = corner(i, j + 1) * (1 - u) + corner(i + 1, j + 1) * u
  return above * (1 - v) + under * v
}

/** Uneven ground: long gullies running down the slope, then smaller and smaller bumps. */
function bumps(x: number, y: number): number {
  return 13 * noise(x / 58, y / 170, 1) + 6 * noise(x / 24, y / 85, 2) + 2.2 * noise(x / 10, y / 34, 3)
}

/** How far the ground has dropped at a distance below the trail: fast under a hard section, slowly elsewhere. */
function drop(x: number, below: number): number {
  let total = 0.5 * below
  for (const { x: middle, steep, tall } of MARKS) {
    const near = Math.exp(-(((x - middle) / 72) ** 2))
    total += near * steep * (below > 0 ? tall * (1 - Math.exp(-below / tall)) : below)
  }
  return total
}

/** The trail height above each column of the drawing, a little wider than what shows. */
const COLUMNS = Array.from({ length: 316 }, (_, step) => ({ x: step * 4 - 30, top: trailY(step * 4 - 30) }))

/** Contour lines, one for each 10 units of height: as on a map, the closer they are, the steeper the ground. */
const CONTOURS = Array.from({ length: 42 }, (_, i) => {
  const height = 82 + i * 10
  const points = COLUMNS.map(({ x, top }) => {
    const below = solve((at) => drop(x, at) + bumps(x, top + at), height - top, -400, 900)
    const y = top + below
    // Shifted sideways too, so that spurs lean and no two look alike.
    return `${(x + 16 * noise(x / 110, y / 75, 4)).toFixed(1)} ${(y + 7 * noise(x / 90, y / 60, 5)).toFixed(1)}`
  })
  // As on a printed map, every fifth line is thicker.
  return { path: `M${points.join('L')}`, width: i % 5 === 2 ? 1.8 : 0.9 }
})
</script>

<template>
  <svg viewBox="0 0 1200 420" preserveAspectRatio="xMaxYMax slice" aria-hidden="true" fill="none" stroke-linejoin="round">
    <clipPath :id="clip"><path :d="HILL" /></clipPath>
    <path :d="HILL" fill="var(--color-ground)" />
    <g :clip-path="`url(#${clip})`" stroke="color-mix(in srgb, var(--color-ink) 32%, var(--color-ground))">
      <path v-for="c in CONTOURS" :key="c.path" :d="c.path" :stroke-width="c.width" />
    </g>
    <path d="M1060 76L1074 236L1092 300C1120 330 1160 338 1200 342" stroke="var(--color-line)" stroke-width="3" />
    <path :d="TRAIL" stroke="var(--color-ink)" stroke-width="4" />
    <g v-for="m in MARKS" :key="m.level" stroke-linecap="round" :stroke-dasharray="`${m.length} 200`" :stroke-dashoffset="-m.from">
      <path :d="TRAIL" pathLength="100" stroke="var(--color-ink)" :stroke-width="m.width + 4" />
      <path :d="TRAIL" pathLength="100" :stroke="LEVEL_COLORS[m.level]" :stroke-width="m.width" />
    </g>
  </svg>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { HeightGrid } from '@/core/types'
import { elevation } from '@/services/elevation'
import { useTrek } from '@/stores/trek'
import { contourLines, type ContourLine } from '@/three/contours'
import { refineGrid, reliefShade, shrinkGrid } from './relief'

const store = useTrek()
const canvas = ref<HTMLCanvasElement | null>(null)
let lines: ContourLine[] = []
let shade: HTMLCanvasElement | null = null
let aspect = 1.6
let frame = 0
let request: AbortController | null = null

/** Lines stay readable whether the area is a hill or a massif. */
function interval(grid: HeightGrid) {
  let min = Infinity
  let max = -Infinity
  for (const v of grid.data) {
    if (v < min) min = v
    if (v > max) max = v
  }
  return [5, 10, 20, 25, 50, 100, 200].find((step) => (max - min) / step <= 44) ?? 400
}

/** Draws every line up to a given share, lowest first, filling the window. */
function draw(share: number) {
  const el = canvas.value
  const ctx = el?.getContext('2d')
  if (!el || !ctx) return
  const ratio = Math.min(devicePixelRatio, 2)
  const w = el.clientWidth
  const h = el.clientHeight
  if (el.width !== Math.round(w * ratio) || el.height !== Math.round(h * ratio)) {
    el.width = Math.round(w * ratio)
    el.height = Math.round(h * ratio)
  }
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
  ctx.clearRect(0, 0, w, h)
  if (!lines.length) return
  const mapW = Math.max(w, h * aspect)
  const mapH = mapW / aspect
  const ox = (w - mapW) / 2
  const oy = (h - mapH) / 2
  if (shade) {
    ctx.globalAlpha = share
    ctx.drawImage(shade, ox, oy, mapW, mapH)
    ctx.globalAlpha = 1
  }
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  const shown = Math.ceil(lines.length * share)
  for (const major of [false, true]) {
    ctx.strokeStyle = major ? 'rgb(18 90 104 / 0.62)' : 'rgb(27 122 140 / 0.38)'
    ctx.lineWidth = major ? 1.7 : 0.9
    ctx.beginPath()
    for (const line of lines.slice(0, shown)) {
      if (line.major !== major) continue
      const p = line.points
      for (let i = 0; i + 1 < p.length; i += 2) {
        const x = ox + p[i]! * mapW
        const y = oy + p[i + 1]! * mapH
        if (i) ctx.lineTo(x, y)
        else ctx.moveTo(x, y)
      }
    }
    ctx.stroke()
  }
}

function show(grid: HeightGrid) {
  const fine = refineGrid(grid, 4)
  lines = contourLines(fine, interval(grid)).sort((a, b) => a.ele - b.ele)
  shade = reliefShade(fine)
  aspect = (grid.bounds.maxX - grid.bounds.minX) / (grid.bounds.maxY - grid.bounds.minY)
  cancelAnimationFrame(frame)
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return draw(1)
  // The mountain rises once, line by line, from the valley up.
  const start = performance.now()
  const step = (now: number) => {
    const t = Math.min(1, (now - start) / 1300)
    draw(1 - (1 - t) ** 3)
    if (t < 1) frame = requestAnimationFrame(step)
  }
  frame = requestAnimationFrame(step)
}

async function showExample() {
  try {
    const response = await fetch('/examples/backdrop.json')
    const json = await response.json()
    if (!store.analysis) show({ ...json, data: Float32Array.from(json.data) })
  } catch {
    // Decoration only: the plain background stays.
  }
}

async function showTrek() {
  const trek = store.analysis
  if (!trek) return
  request?.abort()
  const current = (request = new AbortController())
  const { minX, minY, maxX, maxY } = trek.bounds
  // Same shape as a wide window, with the trail in the middle.
  const width = Math.max((maxX - minX) * 1.3, (maxY - minY) * 1.3 * 1.6, 1500)
  const cx = (minX + maxX) / 2
  const cy = (minY + maxY) / 2
  const bounds = { minX: cx - width / 2, maxX: cx + width / 2, minY: cy - width / 3.2, maxY: cy + width / 3.2 }
  try {
    const grid = await elevation.grid(bounds, trek.origin, width / 720, current.signal)
    if (!current.signal.aborted) show(shrinkGrid(grid, 4))
  } catch {
    // Keep the previous relief.
  }
}

const redraw = () => {
  cancelAnimationFrame(frame)
  frame = requestAnimationFrame(() => draw(1))
}
onMounted(() => {
  addEventListener('resize', redraw)
  void (store.analysis ? showTrek() : showExample())
})
onBeforeUnmount(() => {
  removeEventListener('resize', redraw)
  cancelAnimationFrame(frame)
  request?.abort()
})
watch(() => store.analysis, showTrek)
</script>

<template>
  <canvas ref="canvas" class="screen-only pointer-events-none fixed inset-0 -z-10 h-lvh w-full" aria-hidden="true" />
</template>

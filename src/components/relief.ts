import type { HeightGrid } from '@/core/types'

/**
 * Averages blocks of cells. IGN answers coarse requests with the nearest height, sometimes
 * with rows out of order, so asking for more cells and averaging gives a cleaner relief.
 */
export function shrinkGrid(grid: HeightGrid, factor: number): HeightGrid {
  const width = Math.floor(grid.width / factor)
  const height = Math.floor(grid.height / factor)
  const data = new Float32Array(width * height)
  for (let j = 0; j < height * factor; j++) {
    for (let i = 0; i < width * factor; i++) {
      data[Math.floor(j / factor) * width + Math.floor(i / factor)]! += grid.data[j * grid.width + i]! / factor ** 2
    }
  }
  return { ...grid, width, height, data }
}

/** Catmull-Rom weights for a position t between two cells. */
function weights(t: number): [number, number, number, number] {
  return [
    0.5 * (-t + 2 * t * t - t * t * t),
    0.5 * (2 - 5 * t * t + 3 * t * t * t),
    0.5 * (t + 4 * t * t - 3 * t * t * t),
    0.5 * (-t * t + t * t * t),
  ]
}

/** Smoother copy of a coarse grid, so that contours curve instead of zigzagging. */
export function refineGrid(grid: HeightGrid, factor: number): HeightGrid {
  const width = grid.width * factor
  const height = grid.height * factor
  const data = new Float32Array(width * height)
  const at = (x: number, y: number) =>
    grid.data[Math.min(grid.height - 1, Math.max(0, y)) * grid.width + Math.min(grid.width - 1, Math.max(0, x))]!
  for (let j = 0; j < height; j++) {
    const v = (j + 0.5) / factor - 0.5
    const y = Math.floor(v)
    const wy = weights(v - y)
    for (let i = 0; i < width; i++) {
      const u = (i + 0.5) / factor - 0.5
      const x = Math.floor(u)
      const wx = weights(u - x)
      let sum = 0
      for (let b = 0; b < 4; b++) for (let a = 0; a < 4; a++) sum += at(x + a - 1, y + b - 1) * wx[a]! * wy[b]!
      data[j * width + i] = sum
    }
  }
  return { ...grid, width, height, data }
}

/** Faint shadow on slopes turned away from a north-west light, as on printed maps. */
export function reliefShade(grid: HeightGrid): HTMLCanvasElement {
  const { width, height, data } = grid
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')!
  const image = ctx.createImageData(width, height)
  const cell = (grid.bounds.maxX - grid.bounds.minX) / width
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const i = y * width + x
      const dx = (data[i + 1]! - data[i - 1]!) / (2 * cell)
      const dy = (data[i + width]! - data[i - width]!) / (2 * cell)
      const light = (0.71 - 0.5 * -(dx + dy)) / Math.sqrt(1 + dx * dx + dy * dy)
      const k = i * 4
      const tone = Number.isFinite(light) ? light - 0.71 : 0
      const lit = tone > 0
      image.data[k] = lit ? 255 : 18
      image.data[k + 1] = lit ? 255 : 90
      image.data[k + 2] = lit ? 255 : 104
      image.data[k + 3] = Math.min(1, Math.abs(tone)) * (lit ? 130 : 95)
    }
  }
  ctx.putImageData(image, 0, 0)
  return canvas
}

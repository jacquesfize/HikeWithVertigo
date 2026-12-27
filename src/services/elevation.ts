import { toMercatorBounds } from '@/core/geo'
import type { Bounds, ElevationProvider, HeightGrid, LonLat } from '@/core/types'
import { Cache, createLimiter, HttpError, request } from './http'

const IGN = 'https://data.geopf.fr/wms-r'
/** Real 1 m ground heights, France only, still a few gaps. */
const LIDAR = 'IGNF_LIDAR-HD_MNT_ELEVATION.ELEVATIONGRIDCOVERAGE.LAMB93'
/** Older model, complete but about 3.3 x 4.7 m, repeated when asked for finer cells. */
const RGE = 'ELEVATION.ELEVATIONGRIDCOVERAGE.HIGHRES'
const RGE_CELL = 5
const TERRARIUM = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium'
const TIMEOUT = 20_000
/** Largest IGN request, cells per side. */
const BLOCK = 1024
const TILE = 256
const WORLD = 2 * Math.PI * 6378137
const MAX_ZOOM = 15
const MIN_ZOOM = 9
/** Most cells handled at once, whatever the caller asks. */
const MAX_CELLS = 4096 * 4096

const ignLimit = createLimiter(4)
const terrariumLimit = createLimiter(4)
const ignCache = new Cache<Float32Array>(48)
const tileCache = new Cache<Float32Array | 'missing'>(96)

/** Both services mark unknown ground with impossible heights. */
const clean = (h: number) => (h > -1000 && h < 9000 ? h : NaN)

/** Shares of the grid that IGN does not cover, 0-1, so callers can tell a partial fallback. */
export type PatchedGrid = HeightGrid & { patched: number }

export function decodeBil(buffer: ArrayBuffer, cells: number): Float32Array {
  if (buffer.byteLength !== cells * 4) throw new Error('Unexpected IGN answer')
  const view = new DataView(buffer)
  const out = new Float32Array(cells)
  for (let i = 0; i < cells; i++) out[i] = clean(view.getFloat32(i * 4, true))
  return out
}

async function ignBlock(layer: string, m: Bounds, width: number, height: number, signal?: AbortSignal): Promise<Float32Array> {
  const query = new URLSearchParams({
    SERVICE: 'WMS', VERSION: '1.3.0', REQUEST: 'GetMap', LAYERS: layer, STYLES: '',
    CRS: 'EPSG:3857', BBOX: [m.minX, m.minY, m.maxX, m.maxY].map((v) => v.toFixed(3)).join(','),
    WIDTH: String(width), HEIGHT: String(height), FORMAT: 'image/x-bil;bits=32',
  })
  const url = `${IGN}?${query}`
  const cached = ignCache.get(url)
  if (cached) return cached
  const data = await ignLimit(
    () => request(url, async (r) => decodeBil(await r.arrayBuffer(), width * height), { signal, timeout: TIMEOUT }),
    signal,
  )
  ignCache.set(url, data)
  return data
}

/** Unknown where IGN has no data or a block failed. */
async function ignHeights(layer: string, m: Bounds, width: number, height: number, signal?: AbortSignal): Promise<Float32Array> {
  const out = new Float32Array(width * height).fill(NaN)
  const cx = (m.maxX - m.minX) / width
  const cy = (m.maxY - m.minY) / height
  const jobs: Promise<void>[] = []
  for (let y = 0; y < height; y += BLOCK) {
    for (let x = 0; x < width; x += BLOCK) {
      const w = Math.min(BLOCK, width - x)
      const h = Math.min(BLOCK, height - y)
      const box = { minX: m.minX + x * cx, maxX: m.minX + (x + w) * cx, maxY: m.maxY - y * cy, minY: m.maxY - (y + h) * cy }
      jobs.push(
        ignBlock(layer, box, w, h, signal).then(
          (data) => {
            for (let row = 0; row < h; row++) out.set(data.subarray(row * w, (row + 1) * w), (y + row) * width + x)
          },
          () => signal?.throwIfAborted(),
        ),
      )
    }
  }
  await Promise.all(jobs)
  return out
}

export function decodeTerrarium(rgba: Uint8ClampedArray): Float32Array {
  const out = new Float32Array(rgba.length / 4)
  for (let i = 0; i < out.length; i++) {
    const p = i * 4
    out[i] = rgba[p + 3] === 0 ? NaN : clean(rgba[p]! * 256 + rgba[p + 1]! + rgba[p + 2]! / 256 - 32768)
  }
  return out
}

async function terrariumTile(z: number, x: number, y: number, signal?: AbortSignal): Promise<Float32Array | 'missing'> {
  const key = `${z}/${x}/${y}`
  const cached = tileCache.get(key)
  if (cached) return cached
  let tile: Float32Array | 'missing'
  try {
    tile = await terrariumLimit(
      () =>
        request(`${TERRARIUM}/${key}.png`, async (r) => {
          // Any colour correction would change the heights
          const image = await createImageBitmap(await r.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' })
          const context = new OffscreenCanvas(TILE, TILE).getContext('2d', { willReadFrequently: true })!
          context.drawImage(image, 0, 0)
          image.close()
          return decodeTerrarium(context.getImageData(0, 0, TILE, TILE).data)
        }, { signal, timeout: TIMEOUT }),
      signal,
    )
  } catch (e) {
    // S3 answers 403 or 404 for tiles that do not exist; other faults must not be remembered
    if (!(e instanceof HttpError && (e.status === 404 || e.status === 403))) throw e
    tile = 'missing'
  }
  tileCache.set(key, tile)
  return tile
}

async function terrariumHeights(m: Bounds, width: number, height: number, signal?: AbortSignal): Promise<Float32Array> {
  const cell = (m.maxX - m.minX) / width
  const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.ceil(Math.log2(WORLD / TILE / cell) - 0.3)))
  const size = WORLD / TILE / 2 ** zoom
  // Whole pixels around the area, plus one for interpolation
  const px0 = Math.floor((m.minX + WORLD / 2) / size) - 1
  const py0 = Math.floor((WORLD / 2 - m.maxY) / size) - 1
  const px1 = Math.ceil((m.maxX + WORLD / 2) / size) + 1
  const py1 = Math.ceil((WORLD / 2 - m.minY) / size) + 1
  const w = px1 - px0 + 1
  if (w * (py1 - py0 + 1) > MAX_CELLS) throw new Error('Area too large')
  const mosaic = new Float32Array(w * (py1 - py0 + 1)).fill(NaN)

  async function fill(tx: number, ty: number) {
    let tile: Float32Array | 'missing' = 'missing'
    let up = 0
    // Fine tiles are missing in places: use the coarser one above
    for (; tile === 'missing' && zoom - up >= MIN_ZOOM; up++) tile = await terrariumTile(zoom - up, tx >> up, ty >> up, signal)
    if (tile === 'missing') return
    const shift = 2 ** (up - 1)
    for (let y = Math.max(py0, ty * TILE); y <= Math.min(py1, ty * TILE + TILE - 1); y++) {
      for (let x = Math.max(px0, tx * TILE); x <= Math.min(px1, tx * TILE + TILE - 1); x++) {
        mosaic[(y - py0) * w + x - px0] = tile[(Math.floor(y / shift) % TILE) * TILE + (Math.floor(x / shift) % TILE)]!
      }
    }
  }
  const jobs: Promise<void>[] = []
  for (let ty = Math.floor(py0 / TILE); ty <= Math.floor(py1 / TILE); ty++) {
    for (let tx = Math.floor(px0 / TILE); tx <= Math.floor(px1 / TILE); tx++) jobs.push(fill(tx, ty))
  }
  const results = await Promise.allSettled(jobs)
  signal?.throwIfAborted()
  const failed = results.find((r) => r.status === 'rejected')
  if (failed && results.every((r) => r.status === 'rejected')) throw failed.reason

  const out = new Float32Array(width * height)
  for (let row = 0; row < height; row++) {
    const fy = (WORLD / 2 - (m.maxY - ((row + 0.5) * (m.maxY - m.minY)) / height)) / size - 0.5 - py0
    const y0 = Math.floor(fy)
    const ty = fy - y0
    for (let col = 0; col < width; col++) {
      const fx = (m.minX + (col + 0.5) * cell + WORLD / 2) / size - 0.5 - px0
      const x0 = Math.floor(fx)
      const tx = fx - x0
      const i = y0 * w + x0
      out[row * width + col] =
        (mosaic[i]! * (1 - tx) + mosaic[i + 1]! * tx) * (1 - ty) + (mosaic[i + w]! * (1 - tx) + mosaic[i + w + 1]! * tx) * ty
    }
  }
  return out
}

/** Spreads known values into unknown cells, smoothly, by averaging at ever coarser scales. */
function spread(data: Float32Array, width: number, height: number): Float32Array {
  if (width <= 1 && height <= 1) return data
  const w = Math.ceil(width / 2), h = Math.ceil(height / 2)
  const sum = new Float32Array(w * h), count = new Float32Array(w * h)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const v = data[y * width + x]!
      if (Number.isNaN(v)) continue
      const i = (y >> 1) * w + (x >> 1)
      sum[i]! += v
      count[i]!++
    }
  }
  const coarse = spread(sum.map((s, i) => (count[i] ? s / count[i]! : NaN)), w, h)
  return data.map((v, i) => {
    if (!Number.isNaN(v)) return v
    const cx = Math.min(w - 1, Math.max(0, ((i % width) - 0.5) / 2))
    const cy = Math.min(h - 1, Math.max(0, (Math.floor(i / width) - 0.5) / 2))
    const x0 = Math.floor(cx), y0 = Math.floor(cy)
    const x1 = Math.min(w - 1, x0 + 1), y1 = Math.min(h - 1, y0 + 1)
    const tx = cx - x0, ty = cy - y0
    return (
      (coarse[y0 * w + x0]! * (1 - tx) + coarse[y0 * w + x1]! * tx) * (1 - ty) +
      (coarse[y1 * w + x0]! * (1 - tx) + coarse[y1 * w + x1]! * tx) * ty
    )
  })
}

/**
 * Fills IGN's unknown cells with world terrain. The two models differ by several metres,
 * which would draw a false cliff along the border, so the difference is blended in.
 */
export function patchHeights(ign: Float32Array, world: Float32Array, width: number, height: number): Float32Array {
  const gap = spread(ign.map((h, i) => h - world[i]!), width, height)
  return ign.map((h, i) => (Number.isNaN(h) ? world[i]! + (Number.isNaN(gap[i]!) ? 0 : gap[i]!) : h))
}

/**
 * RGE repeats its nearest value in finer cells, which turns slopes into stairs and makes
 * them look steeper. A tent filter as wide as the real cell restores the slope.
 */
export function removeSteps(data: Float32Array, width: number, height: number, cell: number): Float32Array {
  if (cell >= 2 * RGE_CELL) return data
  // Close to the real cell size, repeats fall irregularly and need a wider filter
  const reach = cell > 3 ? 2.6 * cell : RGE_CELL
  const weights: number[] = []
  for (let k = 0; k * cell < reach; k++) weights.push(1 - (k * cell) / reach)
  const pass = (from: Float32Array, step: number, size: number) =>
    from.map((here, i) => {
      if (Number.isNaN(here)) return NaN
      const place = Math.floor(i / step) % size
      let sum = 0, total = 0
      for (let k = 1 - weights.length; k < weights.length; k++) {
        if (place + k < 0 || place + k >= size) continue
        const v = from[i + k * step]!
        if (Number.isNaN(v)) continue
        sum += v * weights[Math.abs(k)]!
        total += weights[Math.abs(k)]!
      }
      return sum / total
    })
  return pass(pass(data, 1, width), width, height)
}

/** LiDAR blends "no data" into its border cells, so those bordering unknown ground go too. */
export function trimBorder(data: Float32Array, width: number, height: number): Float32Array {
  return data.map((v, i) => {
    const x = i % width, y = Math.floor(i / width)
    for (let r = Math.max(0, y - 1); r <= Math.min(height - 1, y + 1); r++) {
      for (let c = Math.max(0, x - 1); c <= Math.min(width - 1, x + 1); c++) if (Number.isNaN(data[r * width + c]!)) return NaN
    }
    return v
  })
}

/** Averages blocks of k x k cells. */
export function shrink(data: Float32Array, width: number, height: number, k: number): Float32Array {
  const out = new Float32Array(width * height)
  for (let i = 0; i < out.length; i++) {
    const x = (i % width) * k, y = Math.floor(i / width) * k
    let sum = 0, count = 0
    for (let r = y; r < y + k; r++) {
      for (let c = x; c < x + k; c++) {
        const v = data[r * width * k + c]!
        if (Number.isNaN(v)) continue
        sum += v
        count++
      }
    }
    out[i] = count ? sum / count : NaN
  }
  return out
}

const countMissing = (data: Float32Array) => data.reduce((n, h) => n + (Number.isNaN(h) ? 1 : 0), 0)

/** LiDAR first, then the older IGN model for its gaps. */
async function franceHeights(m: Bounds, width: number, height: number, cell: number, signal?: AbortSignal) {
  const older = async () => {
    // Asked for coarse cells, RGE is wrong by up to 300 m near cliffs: ask finer and average
    const k = Math.min(4, Math.max(1, Math.ceil(cell / RGE_CELL)))
    const fine = removeSteps(await ignHeights(RGE, m, width * k, height * k, signal), width * k, height * k, cell / k)
    return k === 1 ? fine : shrink(fine, width, height, k)
  }
  const lidar = await ignHeights(LIDAR, m, width, height, signal)
  const missing = countMissing(lidar)
  if (!missing) return lidar
  if (missing === lidar.length) return older()
  return patchHeights(trimBorder(lidar, width, height), await older(), width, height)
}

export async function loadGrid(bounds: Bounds, origin: LonLat, cellSize: number, signal?: AbortSignal): Promise<PatchedGrid> {
  signal?.throwIfAborted()
  const width = Math.max(1, Math.round((bounds.maxX - bounds.minX) / cellSize))
  const height = Math.max(1, Math.round((bounds.maxY - bounds.minY) / cellSize))
  if (!(width * height <= MAX_CELLS)) throw new Error('Area too large')
  const m = toMercatorBounds(bounds, origin)
  let data = await franceHeights(m, width, height, cellSize, signal)
  const missing = countMissing(data)
  if (missing) {
    try {
      const world = await terrariumHeights(m, width, height, signal)
      data = missing === data.length ? world : patchHeights(data, world, width, height)
    } catch (e) {
      signal?.throwIfAborted()
      // Part of the area is still known: keep it
      if (missing === data.length) throw e
    }
    if (data.every((h) => Number.isNaN(h))) throw new Error('No terrain here')
  }
  const patched = missing / data.length
  return { bounds, width, height, data, source: patched > 0.5 ? 'terrarium' : 'ign', patched }
}

export const elevation: ElevationProvider = { grid: loadGrid }

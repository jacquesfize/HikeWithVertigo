import { longestSide, toMercatorBounds } from '@/core/geo'
import type { Bounds, LonLat, MapLayer } from '@/core/types'
import { createLimiter, request, type Limiter } from './http'

const WORLD = 2 * Math.PI * 6378137
const TILE = 256
/** Longest side of a map image. */
const MAX_PIXELS = 2048

const wmts = (layer: string, format: string) => (z: number, x: number, y: number) =>
  `https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=${layer}&STYLE=normal&FORMAT=${format}` +
  `&TILEMATRIXSET=PM&TILEMATRIX=${z}&TILEROW=${y}&TILECOL=${x}`

interface TileSource {
  url: (z: number, x: number, y: number) => string
  maxZoom: number
  /** Most tiles for one image; the zoom drops until it fits. */
  maxTiles: number
  limit: Limiter
}

const ign = createLimiter(6)
const SOURCES: Record<MapLayer, TileSource> = {
  // Above 17 the plan has no hillshading any more: bare slopes would turn plain white
  ign: { url: wmts('GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2', 'image/png'), maxZoom: 17, maxTiles: 120, limit: ign },
  photo: { url: wmts('ORTHOIMAGERY.ORTHOPHOTOS', 'image/jpeg'), maxZoom: 19, maxTiles: 120, limit: ign },
  // Run by volunteers: https://operations.osmfoundation.org/policies/tiles/
  osm: { url: (z, x, y) => `https://tile.openstreetmap.org/${z}/${x}/${y}.png`, maxZoom: 19, maxTiles: 40, limit: createLimiter(2) },
}

/** Tile range and zoom for an area, about one tile pixel per image pixel. */
export function planTiles(m: Bounds, pixels: number, maxZoom: number, maxTiles: number) {
  const longest = longestSide(m)
  let z = Math.min(maxZoom, Math.max(0, Math.ceil(Math.log2((WORLD / TILE) * (pixels / longest)) - 0.4)))
  for (; ; z--) {
    const size = WORLD / 2 ** z
    const last = 2 ** z - 1
    const index = (v: number) => Math.min(last, Math.max(0, Math.floor(v / size)))
    const x0 = index(m.minX + WORLD / 2)
    const x1 = index(m.maxX + WORLD / 2)
    const y0 = index(WORLD / 2 - m.maxY)
    const y1 = index(WORLD / 2 - m.minY)
    if (z === 0 || (x1 - x0 + 1) * (y1 - y0 + 1) <= maxTiles) return { z, size, x0, x1, y0, y1 }
  }
}

/** A tile that keeps failing is replaced by the coarser one above, blurry but not a hole. */
export async function tileOrParent(url: (z: number, x: number, y: number) => string, z: number, x: number, y: number, signal?: AbortSignal) {
  for (let up = 0; ; up++) {
    try {
      const image = await request(url(z - up, x >> up, y >> up), async (r) => createImageBitmap(await r.blob()), { signal, timeout: 15_000, absent: [404] })
      return { image, up }
    } catch (e) {
      signal?.throwIfAborted()
      if (up === 2 || up === z) throw e
    }
  }
}

function planImage(layer: MapLayer, bounds: Bounds, origin: LonLat) {
  const source = SOURCES[layer]
  const m = toMercatorBounds(bounds, origin)
  return { source, m, plan: planTiles(m, MAX_PIXELS, source.maxZoom, source.maxTiles) }
}

/** Requests the tiles `loadMapImage` would draw, so that a recording keeps them. OpenStreetMap forbids it. */
export async function fetchMapTiles(layer: Exclude<MapLayer, 'osm'>, bounds: Bounds, origin: LonLat): Promise<void> {
  const { source, plan } = planImage(layer, bounds, origin)
  const jobs: Promise<void>[] = []
  for (let y = plan.y0; y <= plan.y1; y++) {
    for (let x = plan.x0; x <= plan.x1; x++) {
      jobs.push(source.limit(async () => (await tileOrParent(source.url, plan.z, x, y)).image.close()))
    }
  }
  await Promise.allSettled(jobs)
}

/**
 * Draws map tiles covering the bounds on one canvas whose edges match the bounds
 * exactly (top = north). Missing tiles leave gaps, unless `whole` is asked for.
 */
export async function loadMapImage(
  layer: MapLayer,
  bounds: Bounds,
  origin: LonLat,
  signal?: AbortSignal,
  whole = false,
): Promise<HTMLCanvasElement> {
  signal?.throwIfAborted()
  const { source, m, plan } = planImage(layer, bounds, origin)
  const spanX = m.maxX - m.minX
  const spanY = m.maxY - m.minY
  // Never larger than what the tiles can fill
  const scale = Math.min(MAX_PIXELS / longestSide(m), (TILE / plan.size) * 2)
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(spanX * scale))
  canvas.height = Math.max(1, Math.round(spanY * scale))
  const context = canvas.getContext('2d')!
  context.imageSmoothingQuality = 'high'
  context.fillStyle = '#e9eef0'
  context.fillRect(0, 0, canvas.width, canvas.height)

  const px = (x: number) => ((x * plan.size - WORLD / 2 - m.minX) / spanX) * canvas.width
  const py = (y: number) => ((m.maxY - (WORLD / 2 - y * plan.size)) / spanY) * canvas.height
  const jobs: Promise<void>[] = []
  for (let y = plan.y0; y <= plan.y1; y++) {
    for (let x = plan.x0; x <= plan.x1; x++) {
      const job = async () => {
        const { image, up } = await tileOrParent(source.url, plan.z, x, y, signal)
        // Part of the parent tile covering this one; the whole image when up is 0
        const part = image.width / 2 ** up
        const sx = (x % 2 ** up) * part
        const sy = (y % 2 ** up) * part
        // Shared rounded edges, so no seams show between tiles
        const left = Math.round(px(x))
        const top = Math.round(py(y))
        context.drawImage(image, sx, sy, part, part, left, top, Math.round(px(x + 1)) - left, Math.round(py(y + 1)) - top)
        image.close()
      }
      jobs.push(source.limit(job, signal))
    }
  }
  const results = await Promise.allSettled(jobs)
  signal?.throwIfAborted()
  const failed = results.filter((r) => r.status === 'rejected').length
  if (failed && (whole || failed === results.length)) throw new Error(`${failed} ${layer} tiles could not be loaded`)
  return canvas
}

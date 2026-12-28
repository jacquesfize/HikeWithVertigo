import { afterEach, describe, expect, it, vi } from 'vitest'
import { mercatorX, padBounds, toLonLat } from '@/core/geo'
import { gridSampler } from '@/core/metrics'
import { ORIGIN, north, track } from '@/core/testing'
import { runAnalysis, terrainChunks } from '@/workers/pipeline'
import { decodeBil, decodeTerrarium, latticeCell, loadGrid, loadLattice, patchHeights, removeSteps, shrink, trimBorder } from './elevation'
import { createLimiter, request } from './http'
import { buildQuery, loadOsm, matchOsm, type OsmElement } from './overpass'
import { planTiles, tileOrParent } from './tiles'

afterEach(() => vi.unstubAllGlobals())

let id = 0
const way = (points: [number, number][], tags: Record<string, string>): OsmElement => ({
  type: 'way', id: ++id, tags, geometry: points.map(([x, y]) => toLonLat(x, y, ORIGIN)),
})

describe('matchOsm', () => {
  it('takes the nearest way going the same direction', () => {
    const facts = matchOsm(north(), [
      way([[3, -10], [3, 500]], { highway: 'path', sac_scale: 'mountain_hiking' }),
      way([[11, -10], [11, 500]], { highway: 'path', sac_scale: 'difficult_alpine_hiking', safety_rope: 'yes' }),
      way([[-50, 200], [50, 200]], { highway: 'via_ferrata' }),
    ], ORIGIN)
    expect(facts.every((f) => f.sac === 2 && !f.equipment.length)).toBe(true)
  })
  it('ignores ways too far away and road bridges', () => {
    const far = way([[25, -10], [25, 500]], { highway: 'path', ladder: 'yes' })
    const road = way([[0, -10], [0, 500]], { highway: 'residential', bridge: 'yes' })
    expect(matchOsm(north(), [far, road], ORIGIN).every((f) => !f.equipment.length && f.sac === null)).toBe(true)
  })
  it('keeps road bridges apart from what is scored, even very short ones', () => {
    const facts = matchOsm(north(), [
      way([[0, -10], [0, 103]], { highway: 'track' }),
      way([[0, 103], [0, 106]], { highway: 'track', bridge: 'yes' }),
      way([[0, 106], [0, 300]], { highway: 'track' }),
      way([[0, 300], [0, 500]], { highway: 'residential', bridge: 'yes' }),
    ], ORIGIN)
    expect(facts.flatMap((f, i) => (f.roadBridge ? [i] : []))[0]).toBe(10)
    expect(facts.filter((f) => f.roadBridge).length).toBeGreaterThan(15)
    expect(facts.every((f) => !f.equipment.length)).toBe(true)
  })
  it('keeps short ladders and nodes that belong to the trail', () => {
    const elements: OsmElement[] = [
      way([[0, -10], [0, 203]], { highway: 'path' }),
      way([[0, 203], [0, 206]], { highway: 'ladder' }),
      way([[0, 206], [0, 500]], { highway: 'path' }),
      way([[12, 300], [12, 303]], { highway: 'ladder' }),
      { type: 'node', id: 1, ...toLonLat(0, 203, ORIGIN), tags: { safety_rope: 'yes' } },
      { type: 'node', id: 2, ...toLonLat(10, 100, ORIGIN), tags: { ladder: 'yes' } },
    ]
    const found = matchOsm(north(), elements, ORIGIN).flatMap((f, i) => (f.equipment.length ? [[i, ...f.equipment]] : []))
    expect(found).toEqual([[20, 'ladder', 'cable']])
  })
})

describe('buildQuery', () => {
  it('asks for coarse squares and never sends the route', () => {
    const samples = north(400)
    const query = buildQuery(samples)
    const boxes = [...query.matchAll(/way\(([^)]*)\)/g)].map((m) => m[1]!.split(',').map(Number))
    // Only two decimals: about 1 km, far too coarse to describe a path
    expect(query).not.toMatch(/\d\.\d{3}/)
    expect(query).not.toContain('around')
    expect(samples.every((s) => boxes.some(([a, b, c, d]) => s.lat >= a! && s.lat <= c! && s.lon >= b! && s.lon <= d!))).toBe(true)
    expect(boxes.length).toBeLessThan(5)
  })
})

describe('loadOsm', () => {
  it('gives up quietly', async () => {
    const fetch = vi.fn(async () => new Response('busy', { status: 504 }))
    vi.stubGlobal('fetch', fetch)
    expect(await loadOsm(north(), ORIGIN)).toBeNull()
    expect(fetch).toHaveBeenCalledTimes(2)
  })
  it('treats an Overpass timeout remark as a failure', async () => {
    vi.stubGlobal('fetch', async () => Response.json({ elements: [], remark: 'runtime error: Query timed out' }))
    expect(await loadOsm(north(), ORIGIN)).toBeNull()
  })
})

describe('http', () => {
  it('limits parallel jobs and drops aborted ones', async () => {
    const limit = createLimiter(2)
    let active = 0, most = 0
    const job = async () => {
      most = Math.max(most, ++active)
      await new Promise((r) => setTimeout(r, 5))
      active--
    }
    const abort = new AbortController()
    const runs = [limit(job), limit(job), limit(job, abort.signal), limit(job)]
    abort.abort()
    const results = await Promise.allSettled(runs)
    expect(results.map((r) => r.status)).toEqual(['fulfilled', 'fulfilled', 'rejected', 'fulfilled'])
    expect(most).toBe(2)
    await limit(job)
  })
  it('retries once, but not for missing files', async () => {
    const fetch = vi.fn().mockResolvedValueOnce(new Response('', { status: 503 })).mockResolvedValueOnce(new Response('ok'))
    vi.stubGlobal('fetch', fetch)
    expect(await request('x', (r) => r.text(), { timeout: 1000 })).toBe('ok')
    const missing = vi.fn(async () => new Response('', { status: 404 }))
    vi.stubGlobal('fetch', missing)
    await expect(request('x', (r) => r.text(), { timeout: 1000 })).rejects.toThrow('404')
    expect(missing).toHaveBeenCalledTimes(1)
  })
})

describe('elevation', () => {
  it('decodes both formats', () => {
    const view = new DataView(new ArrayBuffer(8))
    view.setFloat32(0, 1234.5, true)
    view.setFloat32(4, -99999, true)
    expect([...decodeBil(view.buffer as ArrayBuffer, 2)]).toEqual([1234.5, NaN])
    expect(() => decodeBil(new ArrayBuffer(4), 2)).toThrow()
    expect([...decodeTerrarium(Uint8ClampedArray.from([132, 210, 128, 255, 0, 0, 0, 255, 0, 0, 0, 0]))]).toEqual([1234.5, NaN, NaN])
  })
  it('joins the two models without a false cliff', () => {
    const w = 64, h = 32
    const world = new Float32Array(w * h).map((_, i) => 1000 + (i % w))
    const ign = world.map((v, i) => (i % w < 30 ? v + 15 : NaN))
    const out = patchHeights(ign, world, w, h)
    for (let x = 1; x < w; x++) expect(Math.abs(out[5 * w + x]! - out[5 * w + x - 1]!)).toBeLessThan(3)
  })
})

describe('planTiles', () => {
  it('respects the tile budget and the zoom limit', () => {
    const plan = planTiles({ minX: 650000, minY: 5660000, maxX: 660000, maxY: 5668000 }, 4096, 19, 40)
    expect((plan.x1 - plan.x0 + 1) * (plan.y1 - plan.y0 + 1)).toBeLessThanOrEqual(40)
    expect(planTiles({ minX: 0, minY: 0, maxX: 10, maxY: 10 }, 4096, 19, 40).z).toBe(19)
  })
})

describe('runAnalysis', () => {
  const gpx = { name: 'T', segments: [north(400).map((s) => ({ lat: s.lat, lon: s.lon, ele: null }))] }
  const grid = async (bounds: { minX: number; minY: number; maxX: number; maxY: number }) => ({
    bounds, width: 2, height: 2, data: new Float32Array(4).fill(500), source: 'ign' as const, patched: 0,
  })
  it('covers the trail with small overlapping areas', () => {
    const samples = track(Array.from({ length: 2500 }, (_, i) => ({ x: i * 7, y: i * 7 })))
    const chunks = terrainChunks(samples)
    expect(chunks.length).toBeLessThan(70)
    for (const c of chunks) {
      expect(c.bounds.maxX - c.bounds.minX).toBeLessThanOrEqual(400)
      for (let i = c.start; i <= c.end; i++) {
        const near = padBounds({ minX: samples[i]!.x, maxX: samples[i]!.x, minY: samples[i]!.y, maxY: samples[i]!.y }, 40)
        expect(near.minX >= c.bounds.minX && near.maxY <= c.bounds.maxY).toBe(true)
      }
    }
  })
  it('continues without OpenStreetMap and reports mixed terrain', async () => {
    let calls = 0
    const trek = await runAnalysis(gpx, { grid: async (b) => ({ ...(await grid(b)), patched: calls++ ? 0 : 1 }), osm: async () => null })
    expect(trek).toMatchObject({ osmAvailable: false, terrain: 'mixed', stats: { ascent: 0 } })
    expect(trek.stats.minEle).toBeCloseTo(500)
    expect(trek.metrics).toHaveLength(trek.samples.length)
  })
  it('rejects without any terrain', async () => {
    await expect(runAnalysis(gpx, { grid: async () => { throw new Error('down') }, osm: async () => null })).rejects.toThrow('down')
  })
})

describe('IGN heights', () => {
  it('turns the staircase of repeated values into an even slope', () => {
    const size = 60
    // 1 m cells repeating a 5 m source that climbs 1 m per metre eastwards
    const data = Float32Array.from({ length: size * size }, (_, i) => Math.floor((i % size) / 5) * 5)
    const row = removeSteps(data, size, size, 1).slice(30 * size + 10, 30 * size + 50)
    for (let i = 1; i < row.length; i++) expect(row[i]! - row[i - 1]!).toBeCloseTo(1, 1)
    expect(removeSteps(data, size, size, 15)).toBe(data)
  })
  it('averages finer cells and skips unknown ones', () => {
    expect([...shrink(Float32Array.of(1, 3, NaN, 7, 5, 7, NaN, 9), 2, 1, 2)]).toEqual([4, 8])
  })
  it('drops cells touching unknown ground', () => {
    const data = new Float32Array(25).fill(100)
    data[0] = NaN
    const out = trimBorder(data, 5, 5)
    expect([...out].flatMap((v, i) => (Number.isNaN(v) ? [i] : []))).toEqual([0, 1, 5, 6])
  })
})

describe('terrain requests', () => {
  /** Heights equal to the Mercator x of each cell, relative to a round number. */
  const BASE = 650_000
  function fakeIgn() {
    const boxes: number[][] = []
    vi.stubGlobal('fetch', async (url: string) => {
      const q = new URL(url).searchParams
      const [minX, , maxX] = q.get('BBOX')!.split(',').map(Number)
      const w = Number(q.get('WIDTH')), h = Number(q.get('HEIGHT'))
      boxes.push(q.get('BBOX')!.split(',').map(Number))
      return new Response(Float32Array.from({ length: w * h }, (_, i) => (minX! + ((i % w) + 0.5) * ((maxX! - minX!) / w) - BASE) / 10).buffer)
    })
    return boxes
  }
  it('asks for the same fixed blocks wherever the trail is inside them', async () => {
    const boxes = fakeIgn()
    await loadLattice({ minX: 0, minY: 0, maxX: 90, maxY: 90 }, ORIGIN, 2)
    const block = 512 * latticeCell(2 / Math.cos((ORIGIN.lat * Math.PI) / 180))
    expect(block * Math.cos((ORIGIN.lat * Math.PI) / 180)).toBeGreaterThan(900)
    for (const v of boxes.flat()) expect(Math.abs(v / block - Math.round(v / block))).toBeLessThan(1e-9)
    // A slightly different trail in the same place reveals nothing new
    const count = boxes.length
    await loadLattice({ minX: 7, minY: 3, maxX: 80, maxY: 85 }, ORIGIN, 2)
    expect(boxes).toHaveLength(count)
  })
  it('asks the older model only where LiDAR has gaps', async () => {
    const asked: string[] = []
    vi.stubGlobal('fetch', async (url: string) => {
      const q = new URL(url).searchParams
      const size = Number(q.get('WIDTH')) * Number(q.get('HEIGHT'))
      const lidar = q.get('LAYERS')!.includes('LIDAR')
      asked.push(lidar ? 'lidar' : 'older')
      // The first LiDAR block is empty, the others are complete
      return new Response(new Float32Array(size).fill(lidar && asked.length === 1 ? -9999 : 500).buffer)
    })
    const far = { lon: 2.5, lat: 45 }
    const grid = await loadLattice({ minX: -1500, minY: -1500, maxX: 1500, maxY: 1500 }, far, 20)
    expect(grid.data.every((v) => Math.abs(v - 500) < 0.01)).toBe(true)
    // The empty block, and at most its neighbours, whose border cells are not trusted
    expect(asked.filter((a) => a === 'older').length).toBeLessThanOrEqual(4)
    expect(grid.patched).toBe(0)
  })
  it('places heights correctly, across block borders too', async () => {
    fakeIgn()
    const bounds = { minX: -900, minY: -40, maxX: 900, maxY: 40 }
    const [grid, lattice] = [await loadGrid(bounds, ORIGIN, 4), await loadLattice(bounds, ORIGIN, 4)]
    const k = Math.cos((ORIGIN.lat * Math.PI) / 180)
    const expected = (x: number) => (mercatorX(ORIGIN.lon) + x / k - BASE) / 10
    for (const c of [0, 100, 225, 449]) expect(grid.data[5 * grid.width + c]).toBeCloseTo(expected(-900 + (c + 0.5) * 4), 1)
    const at = gridSampler(lattice)
    for (const x of [-899, -300, 0, 411, 899]) expect(at(x, 12)).toBeCloseTo(expected(x), 1)
  })
})

describe('tileOrParent', () => {
  it('falls back to the tile above', async () => {
    vi.stubGlobal('createImageBitmap', async () => ({ width: 256 }))
    vi.stubGlobal('fetch', async (url: string) => new Response('', { status: url === '14/5/3' ? 200 : 404 }))
    expect(await tileOrParent((z, x, y) => `${z}/${x}/${y}`, 15, 11, 7)).toMatchObject({ up: 1 })
    await expect(tileOrParent((z, x, y) => `${z}/${x}/${y}`, 15, 0, 0)).rejects.toThrow()
  })
})

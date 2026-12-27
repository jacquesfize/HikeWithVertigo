import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fixtureTrek } from '@/dev/fixture'
import { request } from './http'
import { cleanUp, decode, encode, readSaved, record, Recording, removeSaved, replaceSaved } from './saved'

/** Enough of the Cache API for the storage logic. */
function fakeCaches() {
  const stores = new Map<string, Map<string, Response>>()
  const open = async (name: string) => {
    if (!stores.has(name)) stores.set(name, new Map())
    const store = stores.get(name)!
    return {
      match: async (url: string) => store.get(url)?.clone(),
      put: async (url: string, answer: Response) => void store.set(url, answer),
    }
  }
  return {
    stores, open,
    keys: async () => [...stores.keys()],
    delete: async (name: string) => stores.delete(name),
    match: async (url: string) => [...stores.values()].find((s) => s.has(url))?.get(url)?.clone(),
  }
}

const TILE = 'https://maps.test/1/2/3.png'
const { trek } = fixtureTrek()
const hike = (name: string) => ({
  name, fileName: `${name}.gpx`, analysis: trek, settings: { preset: 'very' as const, weights: { drop: 1, slope: 1, ridge: 1, descent: 1, equipment: 1 } },
})
const complete = async () => ({ bytes: 10, missing: 0 })
const partial = async () => ({ bytes: 5, missing: 2 })
const load = (url: string, absent?: number[]) => request(url, (r) => r.text(), { timeout: 1000, retry: false, absent })
let storage: ReturnType<typeof fakeCaches>

beforeEach(() => {
  storage = fakeCaches()
  vi.stubGlobal('caches', storage)
  vi.stubGlobal('navigator', {
    locks: { request: async (_: string, a: unknown, b?: unknown) => ((b ?? a) as (lock: object) => unknown)({}) },
  })
})
afterEach(() => {
  record(null)
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

it('keeps Infinity and NaN, and text that looks like them', () => {
  const value = { edge: Infinity, low: -Infinity, unknown: NaN, name: 'Infinity', list: [1.5, Infinity, null] }
  expect(decode(encode(value))).toEqual(value)
})

describe('saved hike', () => {
  it('comes back identical', async () => {
    trek.metrics[0]!.edgeLeft = Infinity
    await replaceSaved(hike('one'), complete)
    expect(await readSaved()).toEqual({ ...hike('one'), bytes: 10, missing: 0 })
  })

  it('is replaced only by a finished download', async () => {
    await replaceSaved(hike('one'), complete)
    await expect(replaceSaved(hike('two'), async (name) => {
      await (await storage.open(name)).put(TILE, new Response('half'))
      expect((await readSaved())?.name).toBe('one')
      throw new Error('cut')
    })).rejects.toThrow('cut')
    expect((await readSaved())?.name).toBe('one')
    expect(storage.stores.size).toBe(1)

    vi.useFakeTimers({ now: Date.now() + 1000 })
    await replaceSaved(hike('two'), complete)
    expect((await readSaved())?.name).toBe('two')
    expect(storage.stores.size).toBe(1)
  })

  it('never gives up a complete hike for an incomplete one', async () => {
    await replaceSaved(hike('one'), complete)
    vi.useFakeTimers({ now: Date.now() + 1000 })
    expect(await replaceSaved(hike('two'), partial)).toBeNull()
    expect((await readSaved())?.name).toBe('one')
  })

  it('says when it is incomplete, and can then be completed', async () => {
    expect((await replaceSaved(hike('one'), partial))?.missing).toBe(2)
    vi.useFakeTimers({ now: Date.now() + 1000 })
    expect((await replaceSaved(hike('one'), complete))?.missing).toBe(0)
    expect((await readSaved())?.missing).toBe(0)
  })

  it('ignores and frees unfinished, unreadable or older data', async () => {
    await storage.open('hike-0-1')
    await storage.open('hike-1-1')
    await (await storage.open('hike-1-2')).put('/saved-hike.json', new Response('{"analysis"'))
    await storage.open('app-abc')
    expect(await readSaved()).toBeNull()
    await cleanUp()
    expect([...storage.stores.keys()]).toEqual(['app-abc'])
  })

  it('can be deleted', async () => {
    await replaceSaved(hike('one'), complete)
    await removeSaved()
    expect(await readSaved()).toBeNull()
    expect(storage.stores.size).toBe(0)
  })
})

describe('requests', () => {
  const start = async () => {
    const recording = new Recording((await storage.open('hike-1-1')) as unknown as Cache, () => {})
    record(recording)
    return recording
  }

  it('are answered from the saved hike without network', async () => {
    const fetch = vi.fn(async () => new Response('tile'))
    vi.stubGlobal('fetch', fetch)
    const recording = await start()
    expect(await load(TILE)).toBe('tile')
    record(null)
    fetch.mockRejectedValue(new TypeError('offline'))
    expect(await load(TILE)).toBe('tile')
    await expect(load(`${TILE}?other`)).rejects.toThrow('offline')
    expect([recording.stored, recording.missing, recording.bytes]).toEqual([1, 0, 4])
  })

  it('are never saved while only viewing', async () => {
    vi.stubGlobal('fetch', async () => new Response('tile'))
    await load(TILE)
    expect(await storage.match(TILE)).toBeUndefined()
  })

  it('remember that a tile does not exist, but count real faults', async () => {
    const recording = await start()
    vi.stubGlobal('fetch', async () => new Response('', { status: 404 }))
    await expect(load(TILE, [404])).rejects.toThrow('HTTP 404')
    vi.stubGlobal('fetch', async () => new Response('', { status: 503 }))
    await expect(load(`${TILE}?busy`, [404])).rejects.toThrow('HTTP 503')
    expect([recording.stored, recording.missing]).toEqual([1, 1])
    // Answered by the saved 404, not by the 503 of the server
    record(null)
    await expect(load(TILE, [404])).rejects.toThrow('HTTP 404')
  })

  it('do not save an answer that cannot be read', async () => {
    const recording = await start()
    vi.stubGlobal('fetch', async () => new Response('<error/>'))
    await expect(request(TILE, async () => { throw new Error('bad') }, { timeout: 1000, retry: false })).rejects.toThrow('bad')
    expect([recording.stored, recording.missing]).toEqual([0, 1])
  })

  it('report a full storage', async () => {
    vi.stubGlobal('fetch', async () => new Response('tile'))
    const full = vi.fn()
    record(new Recording({ put: async () => { throw new DOMException('', 'QuotaExceededError') } } as unknown as Cache, full))
    await load(TILE).catch(() => {})
    expect(full).toHaveBeenCalled()
  })

  it('work without the Cache API', async () => {
    vi.stubGlobal('caches', undefined)
    vi.stubGlobal('fetch', async () => new Response('tile'))
    expect(await load(TILE)).toBe('tile')
    expect(await readSaved()).toBeNull()
  })
})

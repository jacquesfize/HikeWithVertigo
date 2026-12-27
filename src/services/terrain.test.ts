import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { HeightGrid } from '@/core/types'
import type { TerrainRequest } from '@/workers/terrain.worker'

class FakeWorker {
  static all: FakeWorker[] = []
  sent: TerrainRequest[] = []
  onmessage: (e: { data: unknown }) => void = () => {}
  onerror: (e: { message: string }) => void = () => {}
  terminate = vi.fn()
  constructor() { FakeWorker.all.push(this) }
  postMessage(message: TerrainRequest) { this.sent.push(message) }
}

const bounds = { minX: 0, minY: 0, maxX: 10, maxY: 10 }
const origin = { lon: 5, lat: 45 }
const grid = (height: number): HeightGrid => ({ bounds, width: 1, height: 1, data: new Float32Array([height]), source: 'ign' })

let elevation: typeof import('./terrain').elevation
beforeEach(async () => {
  FakeWorker.all = []
  vi.stubGlobal('Worker', FakeWorker)
  vi.resetModules()
  elevation = (await import('./terrain')).elevation
})
afterEach(() => vi.unstubAllGlobals())

describe('terrain worker', () => {
  it('gives each request its own answer, whatever the order', async () => {
    const [a, b] = [elevation.grid(bounds, origin, 1), elevation.grid(bounds, origin, 2)]
    expect(FakeWorker.all).toHaveLength(1)
    const w = FakeWorker.all[0]!
    w.onmessage({ data: { type: 'done', id: w.sent[1]!.id, grid: grid(2) } })
    w.onmessage({ data: { type: 'error', id: w.sent[0]!.id, message: 'No terrain here' } })
    await expect(a).rejects.toThrow('No terrain here')
    expect((await b).data[0]).toBe(2)
  })
  it('stops the download when the request is aborted', async () => {
    const controller = new AbortController()
    const result = elevation.grid(bounds, origin, 1, controller.signal)
    controller.abort()
    await expect(result).rejects.toMatchObject({ name: 'AbortError' })
    const { sent } = FakeWorker.all[0]!
    expect(sent[1]).toEqual({ type: 'cancel', id: sent[0]!.id })
  })
  it('starts again after a crash', async () => {
    const lost = elevation.grid(bounds, origin, 1)
    FakeWorker.all[0]!.onerror({ message: 'out of memory' })
    await expect(lost).rejects.toThrow('out of memory')
    const next = elevation.grid(bounds, origin, 1)
    const w = FakeWorker.all[1]!
    w.onmessage({ data: { type: 'done', id: w.sent[0]!.id, grid: grid(3) } })
    expect((await next).data[0]).toBe(3)
  })
})

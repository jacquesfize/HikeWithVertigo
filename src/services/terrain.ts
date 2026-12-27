import type { ElevationProvider, HeightGrid } from '@/core/types'
import type { TerrainAnswer, TerrainRequest } from '@/workers/terrain.worker'

interface Waiting { resolve(grid: HeightGrid): void; reject(error: unknown): void }

/** One worker for all 3D views, kept alive because it holds the downloaded heights. */
let worker: Worker | null = null
const waiting = new Map<number, Waiting>()
let lastId = 0

function start(): Worker {
  const started = new Worker(new URL('../workers/terrain.worker.ts', import.meta.url), { type: 'module' })
  started.onmessage = ({ data }: MessageEvent<TerrainAnswer>) => {
    if (data.type === 'done') waiting.get(data.id)?.resolve(data.grid)
    else waiting.get(data.id)?.reject(new Error(data.message))
  }
  /** A broken worker answers nobody: fail what is waiting, the next request starts a new one. */
  const fail = (message: string) => {
    started.terminate()
    if (worker === started) worker = null
    for (const w of [...waiting.values()]) w.reject(new Error(message))
  }
  started.onerror = (e) => fail(e.message || 'Terrain worker failed')
  started.onmessageerror = () => fail('Unreadable terrain')
  return started
}

/** Terrain for the 3D views, computed in a worker so that the page never freezes. */
export const elevation: ElevationProvider = {
  async grid(bounds, origin, cellSize, signal) {
    signal?.throwIfAborted()
    const target = (worker ??= start())
    const send = (message: TerrainRequest) => target.postMessage(message)
    const id = ++lastId
    let cancel = () => {}
    try {
      return await new Promise<HeightGrid>((resolve, reject) => {
        waiting.set(id, { resolve, reject })
        cancel = () => {
          send({ type: 'cancel', id })
          reject(signal!.reason)
        }
        signal?.addEventListener('abort', cancel, { once: true })
        send({ type: 'load', id, bounds, origin, cellSize })
      })
    } finally {
      signal?.removeEventListener('abort', cancel)
      waiting.delete(id)
    }
  },
}

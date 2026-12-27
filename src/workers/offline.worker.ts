import type { LonLat } from '@/core/types'
import { loadGrid } from '@/services/elevation'
import { record, Recording } from '@/services/saved'
import { fetchMapTiles } from '@/services/tiles'
import type { Area } from '@/three/areas'

/**
 * Downloads what the 3D views would, while recording it. A worker of its own, because the
 * recording covers its whole thread and its empty memory lets no request go unnoticed.
 */
export interface OfflineRequest { cacheName: string; origin: LonLat; areas: Area[] }
export type OfflineAnswer =
  | { type: 'progress'; ratio: number }
  | { type: 'done'; bytes: number; missing: number }
  | { type: 'error'; error: 'network' | 'storage' }

/** Above this share of failures the connection is down: nothing usable was saved. */
const MAX_MISSING = 0.1

const answer = (message: OfflineAnswer) => self.postMessage(message)

self.onmessage = async ({ data }: MessageEvent<OfflineRequest>) => {
  const { cacheName, origin, areas } = data
  let full = false
  try {
    const recording = new Recording(await caches.open(cacheName), () => { full = true })
    record(recording)
    let done = 0
    const step = () => answer({ type: 'progress', ratio: ++done / (areas.length * 3) })
    // One area at a time: each terrain needs a lot of memory
    for (const { bounds, cell } of areas) {
      await Promise.all([
        // Failures are counted by the recording
        loadGrid(bounds, origin, cell).catch(() => {}).then(step),
        fetchMapTiles('ign', bounds, origin).then(step),
        fetchMapTiles('photo', bounds, origin).then(step),
      ])
      if (full) return answer({ type: 'error', error: 'storage' })
    }
    const { bytes, missing, stored } = recording
    answer(missing > stored * MAX_MISSING ? { type: 'error', error: 'network' } : { type: 'done', bytes, missing })
  } catch {
    answer({ type: 'error', error: 'storage' })
  }
}

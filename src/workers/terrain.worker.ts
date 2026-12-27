import type { Bounds, HeightGrid, LonLat } from '@/core/types'
import { loadGrid } from '@/services/elevation'

export type TerrainRequest =
  | { type: 'load'; id: number; bounds: Bounds; origin: LonLat; cellSize: number }
  | { type: 'cancel'; id: number }
export type TerrainAnswer =
  | { type: 'done'; id: number; grid: HeightGrid }
  | { type: 'error'; id: number; message: string }

const running = new Map<number, AbortController>()

self.onmessage = async ({ data }: MessageEvent<TerrainRequest>) => {
  const { id } = data
  if (data.type === 'cancel') {
    running.get(id)?.abort()
    return
  }
  const controller = new AbortController()
  running.set(id, controller)
  try {
    const grid = await loadGrid(data.bounds, data.origin, data.cellSize, controller.signal)
    // The heights are moved, not copied: loadGrid makes a new array each time
    if (!controller.signal.aborted) self.postMessage({ type: 'done', id, grid } satisfies TerrainAnswer, { transfer: [grid.data.buffer] })
  } catch (e) {
    if (!controller.signal.aborted) {
      self.postMessage({ type: 'error', id, message: e instanceof Error ? e.message : String(e) } satisfies TerrainAnswer)
    }
  } finally {
    running.delete(id)
  }
}

import type { OfflineAnswer, OfflineRequest } from '@/workers/offline.worker'

export class DownloadError extends Error {
  constructor(public readonly kind: 'network' | 'storage') {
    super(`Saving failed: ${kind}`)
  }
}

/** Downloads areas into a cache, in a worker. Aborting stops every request at once. */
export async function downloadAreas(
  request: OfflineRequest, onProgress: (ratio: number) => void, signal: AbortSignal,
): Promise<{ bytes: number; missing: number }> {
  signal.throwIfAborted()
  const worker = new Worker(new URL('../workers/offline.worker.ts', import.meta.url), { type: 'module' })
  try {
    return await new Promise((resolve, reject) => {
      signal.addEventListener('abort', () => reject(signal.reason), { once: true })
      worker.onmessage = ({ data }: MessageEvent<OfflineAnswer>) => {
        if (data.type === 'progress') onProgress(data.ratio)
        else if (data.type === 'done') resolve(data)
        else reject(new DownloadError(data.error))
      }
      worker.onerror = (e) => reject(new Error(e.message || 'Offline worker failed'))
      worker.postMessage(request)
    })
  } finally {
    worker.terminate()
  }
}

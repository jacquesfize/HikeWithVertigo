import type { AnalysisProgress, ParsedGpx, TrekAnalysis } from '@/core/types'
import type { WorkerAnswer } from '@/workers/analysis.worker'

/** Runs the whole analysis in a Web Worker. Rejects with AbortError when aborted. */
export async function analyseTrek(
  gpx: ParsedGpx,
  onProgress?: (p: AnalysisProgress) => void,
  signal?: AbortSignal,
): Promise<TrekAnalysis> {
  const aborted = () => new DOMException('Analysis aborted', 'AbortError')
  if (signal?.aborted) throw aborted()
  const worker = new Worker(new URL('../workers/analysis.worker.ts', import.meta.url), { type: 'module' })
  let cancel = () => {}
  try {
    return await new Promise<TrekAnalysis>((resolve, reject) => {
      cancel = () => reject(aborted())
      signal?.addEventListener('abort', cancel, { once: true })
      worker.onmessage = ({ data }: MessageEvent<WorkerAnswer>) => {
        if (data.type === 'progress') onProgress?.(data.progress)
        else if (data.type === 'done') resolve(data.result)
        else reject(new Error(data.message))
      }
      worker.onerror = (e) => reject(new Error(e.message || 'Analysis worker failed'))
      worker.onmessageerror = () => reject(new Error('Unreadable analysis result'))
      worker.postMessage(gpx)
    })
  } finally {
    signal?.removeEventListener('abort', cancel)
    worker.terminate()
  }
}

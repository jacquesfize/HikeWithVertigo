import type { AnalysisProgress, ParsedGpx, TrekAnalysis } from '@/core/types'
import { loadLattice } from '@/services/elevation'
import { loadOsm } from '@/services/overpass'
import { runAnalysis } from './pipeline'

export type WorkerAnswer =
  | { type: 'progress'; progress: AnalysisProgress }
  | { type: 'done'; result: TrekAnalysis }
  | { type: 'error'; message: string }

const answer = (message: WorkerAnswer) => self.postMessage(message)

self.onmessage = async (event: MessageEvent<ParsedGpx>) => {
  try {
    const result = await runAnalysis(event.data, { grid: loadLattice, osm: loadOsm }, (progress) => answer({ type: 'progress', progress }))
    answer({ type: 'done', result })
  } catch (e) {
    answer({ type: 'error', message: e instanceof Error ? e.message : String(e) })
  }
}

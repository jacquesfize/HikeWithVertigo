import { computed, shallowReactive } from 'vue'

export type CaptureKind = 'map'
type Capture = () => Promise<Blob>

/** The 3D map publishes its picture here while it has something to show. */
const sources = shallowReactive<Partial<Record<CaptureKind, Capture>>>({})
export const canCapture = computed(() => sources.map !== undefined)

export function setCapture(kind: CaptureKind, capture: Capture | null) {
  if (capture) sources[kind] = capture
  else delete sources[kind]
}

/** Null when the scene is absent or fails: exports carry on without it. */
export async function capture(kind: CaptureKind): Promise<Blob | null> {
  try {
    return (await sources[kind]?.()) ?? null
  } catch {
    return null
  }
}

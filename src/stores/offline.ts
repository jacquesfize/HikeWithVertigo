import { defineStore } from 'pinia'
import { computed, ref, shallowRef, toRaw } from 'vue'
import { PRESETS } from '@/core/config'
import { scoreTrek } from '@/core/score'
import type { PresetKey, VertigoSettings } from '@/core/types'
import { DownloadError, downloadAreas } from '@/services/download'
import { canSave, cleanUp, readSaved, removeSaved, replaceSaved, type SavedHike } from '@/services/saved'
import { allAreas } from '@/three/areas'
import { useSettings } from './settings'
import { useTrek } from './trek'

export type OfflineError = 'network' | 'storage' | 'incomplete' | 'gone'

export const useOffline = defineStore('offline', () => {
  const trek = useTrek()
  const settings = useSettings()
  const supported = canSave()
  const online = ref(navigator.onLine)
  const saved = shallowRef<Omit<SavedHike, 'analysis'> | null>(null)
  /** Share done, null when nothing is being saved. */
  const progress = ref<number | null>(null)
  const error = ref<OfflineError | null>(null)
  const canStart = computed(() => supported && online.value && trek.status === 'ready' && progress.value === null)
  let running: AbortController | null = null

  addEventListener('online', () => (online.value = true))
  addEventListener('offline', () => (online.value = false))

  /** The analysis can be large: it is read again when the hike is opened. */
  function remember(hike: SavedHike | null) {
    if (!hike) return void (saved.value = null)
    const { analysis: _, ...summary } = hike
    saved.value = summary
  }
  const refresh = async () => remember(await readSaved())
  if (supported) void refresh().then(cleanUp).catch(() => {})

  async function save() {
    const analysis = trek.analysis
    if (!analysis || !canStart.value) return
    const run = (running = new AbortController())
    error.value = null
    progress.value = 0
    // Asks the browser not to erase the hike when space runs low; it may refuse
    void navigator.storage?.persist?.().catch(() => false)
    const current: VertigoSettings = { preset: settings.vertigo.preset, weights: { ...toRaw(settings.vertigo.weights) } }
    // The presets are one tap away on the trail, and each finds other sections
    const presets = (Object.keys(PRESETS) as PresetKey[]).map((preset) => ({ preset, weights: PRESETS[preset].weights }))
    const areas = allAreas(analysis, [current, ...presets].flatMap((s) => scoreTrek(analysis, s).sections))
    const { fileName } = trek
    try {
      const hike = await replaceSaved({ name: analysis.name ?? fileName ?? 'GPX', fileName, analysis, settings: current }, (cacheName) =>
        downloadAreas({ cacheName, origin: analysis.origin, areas }, (ratio) => (progress.value = ratio), run.signal))
      if (hike) remember(hike)
      else error.value = 'incomplete'
    } catch (e) {
      if (!run.signal.aborted) error.value = e instanceof DownloadError ? e.kind : 'storage'
    }
    progress.value = null
  }

  async function open() {
    error.value = null
    const hike = await readSaved()
    remember(hike)
    // Another tab may have deleted it, or the browser to free space
    if (!hike) return void (error.value = 'gone')
    settings.vertigo.preset = hike.settings.preset
    Object.assign(settings.vertigo.weights, hike.settings.weights)
    trek.open(hike.analysis, hike.fileName)
  }

  async function remove() {
    error.value = null
    await removeSaved()
    await refresh()
  }

  return { supported, online, saved, progress, error, canStart, save, cancel: () => running?.abort(), open, remove }
})

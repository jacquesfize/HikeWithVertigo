import { defineStore } from 'pinia'
import { reactive, ref, watch } from 'vue'
import { PRESETS } from '@/core/config'
import type { FactorKey, MapLayer, PresetKey, VertigoSettings } from '@/core/types'

const KEY = 'vertigo'

/** The settings of the last visit. Anything missing or unreadable falls back to the preset. */
export function readVertigo(saved: string | null): VertigoSettings {
  let data: { preset?: unknown; weights?: Record<string, unknown> } | null = null
  try {
    data = JSON.parse(saved ?? 'null')
  } catch { /* damaged: start again from the default */ }
  const preset = typeof data?.preset === 'string' && Object.hasOwn(PRESETS, data.preset) ? (data.preset as PresetKey) : 'sensitive'
  const weights = { ...PRESETS[preset].weights }
  for (const f of Object.keys(weights) as FactorKey[]) {
    const w = data?.weights?.[f]
    if (typeof w === 'number' && w >= 0 && w <= 1) weights[f] = w
  }
  return { preset, weights }
}

export const useSettings = defineStore('settings', () => {
  const vertigo = reactive<VertigoSettings>(readVertigo(localStorage.getItem(KEY)))
  const layer = ref<MapLayer>('ign')
  const contours = ref(false)
  watch(vertigo, (v) => localStorage.setItem(KEY, JSON.stringify(v)))

  function applyPreset(preset: PresetKey) {
    vertigo.preset = preset
    Object.assign(vertigo.weights, PRESETS[preset].weights)
  }

  return { vertigo, layer, contours, applyPreset }
})

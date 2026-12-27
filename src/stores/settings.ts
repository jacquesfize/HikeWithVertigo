import { defineStore } from 'pinia'
import { reactive, ref } from 'vue'
import { PRESETS } from '@/core/config'
import type { MapLayer, PresetKey, VertigoSettings } from '@/core/types'

export const useSettings = defineStore('settings', () => {
  const vertigo = reactive<VertigoSettings>({ preset: 'sensitive', weights: { ...PRESETS.sensitive.weights } })
  const layer = ref<MapLayer>('ign')

  function applyPreset(preset: PresetKey) {
    vertigo.preset = preset
    Object.assign(vertigo.weights, PRESETS[preset].weights)
  }

  return { vertigo, layer, applyPreset }
})

import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it } from 'vitest'
import { nextTick } from 'vue'
import { PRESETS } from '@/core/config'
import { readVertigo, useSettings } from './settings'

const standard = { preset: 'sensitive', weights: PRESETS.sensitive.weights }

describe('settings', () => {
  beforeEach(() => {
    localStorage.clear()
    setActivePinia(createPinia())
  })

  it('come back on the next visit', async () => {
    const settings = useSettings()
    settings.applyPreset('very')
    settings.vertigo.weights.drop = 0
    await nextTick()
    setActivePinia(createPinia())
    expect(useSettings().vertigo).toEqual({ preset: 'very', weights: { ...PRESETS.very.weights, drop: 0 } })
  })

  it('fall back to the preset when what was saved is unusable', () => {
    for (const saved of [null, '', '{', 'null', '3', '{"preset":"toString"}', '{"weights":null}']) expect(readVertigo(saved)).toEqual(standard)
    expect(readVertigo('{"preset":"uneasy","weights":{"drop":7,"slope":"1","ridge":0.2}}')).toEqual({
      preset: 'uneasy', weights: { ...PRESETS.uneasy.weights, ridge: 0.2 },
    })
  })
})

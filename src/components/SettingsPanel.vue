<script setup lang="ts">
import { computed } from 'vue'
import { PRESETS } from '@/core/config'
import type { FactorKey, PresetKey } from '@/core/types'
import { useFormat } from '@/i18n/format'
import { useSettings } from '@/stores/settings'
import BasePanel from './BasePanel.vue'
import SegmentedControl from './SegmentedControl.vue'
import { strengthKey } from './strength'

const FACTORS: FactorKey[] = ['drop', 'slope', 'ridge', 'descent', 'equipment']
const settings = useSettings()
const { t } = useFormat()

const presets = computed(() =>
  (['uneasy', 'sensitive', 'very'] as PresetKey[]).map((value) => ({ value, label: t(`settings.preset.${value}`) })),
)
const preset = computed({ get: () => settings.vertigo.preset, set: settings.applyPreset })
const adjusted = computed(() => {
  const original = PRESETS[settings.vertigo.preset].weights
  return FACTORS.some((f) => Math.abs(original[f] - settings.vertigo.weights[f]) > 0.001)
})
const strength = (f: FactorKey) => t(`settings.strength.${strengthKey(settings.vertigo.weights[f])}`)
</script>

<template>
  <BasePanel class="@container flex flex-col gap-3 p-5" aria-labelledby="settings-title">
    <div class="flex flex-wrap items-center gap-x-5 gap-y-2">
      <h2 id="settings-title">{{ t('settings.title') }}</h2>
      <SegmentedControl v-model="preset" class="border border-line max-sm:w-full" :legend="t('settings.presets')" :options="presets" />
      <button v-if="adjusted" type="button" class="btn-text min-h-10 text-sm font-semibold" @click="settings.applyPreset(settings.vertigo.preset)">
        {{ t('settings.reset') }}
      </button>
    </div>
    <div class="grid grow content-center gap-x-6 gap-y-3 @md:grid-cols-2 @lg:grid-cols-5 @lg:gap-x-4 @2xl:gap-x-6">
      <div v-for="f in FACTORS" :key="f" class="flex flex-col">
        <label :for="`weight-${f}`" class="leading-tight font-semibold @lg:max-2xl:text-[0.9375rem]">{{ t(`settings.factors.${f}`) }}</label>
        <input
          :id="`weight-${f}`" v-model.number="settings.vertigo.weights[f]" class="slider mt-auto"
          type="range" min="0" max="1" step="0.05" :aria-valuetext="strength(f)"
          :style="{ '--fill': `${settings.vertigo.weights[f] * 100}%` }"
        />
        <p class="-mt-1 text-sm text-ink-soft" aria-hidden="true">{{ strength(f) }}</p>
      </div>
    </div>
  </BasePanel>
</template>

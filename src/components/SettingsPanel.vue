<script setup lang="ts">
import { computed, ref } from 'vue'
import { PRESETS } from '@/core/config'
import type { FactorKey, PresetKey } from '@/core/types'
import { useFormat } from '@/i18n/format'
import { useSettings } from '@/stores/settings'
import AppIcon from './AppIcon.vue'
import BasePanel from './BasePanel.vue'
import SegmentedControl from './SegmentedControl.vue'
import { strengthKey } from './strength'

const FACTORS: FactorKey[] = ['drop', 'slope', 'ridge', 'descent', 'equipment']
const settings = useSettings()
const { t } = useFormat()
/** On a phone the sliders push the map far down: they open on request. */
const showFactors = ref(false)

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
  <BasePanel class="@container flex flex-col gap-2 px-5 py-3.5" aria-labelledby="settings-title">
    <div class="flex flex-wrap items-center gap-x-5 gap-y-2">
      <h2 id="settings-title">{{ t('settings.title') }}</h2>
      <SegmentedControl v-model="preset" class="border border-line max-sm:w-full" :legend="t('settings.presets')" :options="presets" />
      <button v-if="adjusted" type="button" class="btn-text min-h-10 text-sm font-semibold" @click="settings.applyPreset(settings.vertigo.preset)">
        {{ t('settings.reset') }}
      </button>
    </div>
    <button
      type="button" class="btn btn-plain text-sm sm:hidden" :aria-expanded="showFactors" aria-controls="factors"
      @click="showFactors = !showFactors"
    >
      {{ showFactors ? t('settings.hideFactors') : t('settings.showFactors') }}
      <AppIcon name="down" :class="{ 'rotate-180': showFactors }" />
    </button>
    <!-- Narrow: one row per factor. Wide: one column each, as wide as its label needs. -->
    <div id="factors" class="my-auto flex flex-col gap-x-5 @lg:flex-row @lg:items-end" :class="{ 'max-sm:hidden': !showFactors }">
      <div v-for="f in FACTORS" :key="f" class="flex items-center gap-3 @lg:flex-auto @lg:flex-col @lg:items-stretch @lg:gap-0">
        <div class="text-sm leading-tight @max-lg:w-36 @max-lg:shrink-0 @max-lg:py-1">
          <label :for="`weight-${f}`" class="block font-semibold">{{ t(`settings.factors.${f}`) }}</label>
          <!-- Screen readers get it from the slider -->
          <span class="text-ink-soft" aria-hidden="true">{{ strength(f) }}</span>
        </div>
        <input
          :id="`weight-${f}`" v-model.number="settings.vertigo.weights[f]" class="slider lg:pointer-fine:h-8"
          type="range" min="0" max="1" step="0.05" :aria-valuetext="strength(f)"
          :style="{ '--fill': `${settings.vertigo.weights[f] * 100}%` }"
        />
      </div>
    </div>
  </BasePanel>
</template>

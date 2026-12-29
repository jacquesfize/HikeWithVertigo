<script setup lang="ts">
import { computed, ref } from 'vue'
import { ANALYSIS } from '@/core/config'
import type { AnalysisStep } from '@/core/types'
import { useFormat } from '@/i18n/format'
import { useOffline } from '@/stores/offline'
import { useTrek } from '@/stores/trek'
import AppIcon from './AppIcon.vue'
import BasePanel from './BasePanel.vue'
import OfflineMenu from './OfflineMenu.vue'
import RouteSummary from './RouteSummary.vue'

const MAX_BYTES = 25 * 1024 * 1024
const STEPS: AnalysisStep[] = ['terrain', 'osm', 'metrics']

const store = useTrek()
const offline = useOffline()
const { t, length, percent } = useFormat()
const input = ref<HTMLInputElement | null>(null)
const tooBig = ref(false)
/** Counts nested dragenter events, so crossing a child does not end the drag. */
const depth = ref(0)

const error = computed(() => {
  if (tooBig.value) return t('upload.errors.size')
  return store.error ? t(`upload.errors.${store.error}`, { max: length(ANALYSIS.maxLengthKm * 1000) }) : null
})
const step = computed(() => (store.progress ? t(`upload.steps.${store.progress.step}`) : t('upload.steps.read')))
const ratio = computed(() => {
  const p = store.progress
  return p ? (STEPS.indexOf(p.step) + Math.min(1, Math.max(0, p.ratio))) / STEPS.length : 0
})

function open(file: File | null | undefined) {
  if (!file) return
  tooBig.value = file.size > MAX_BYTES
  if (!tooBig.value) void store.loadFile(file)
}
function onPick() {
  open(input.value?.files?.[0])
  if (input.value) input.value.value = ''
}
function onDrop(e: DragEvent) {
  depth.value = 0
  open(e.dataTransfer?.files[0])
}
function example() {
  tooBig.value = false
  void store.loadExample()
}
</script>

<template>
  <BasePanel
    class="flex flex-col px-5 py-3.5" aria-labelledby="upload-title"
    @dragenter.prevent="depth++" @dragleave="depth--" @dragover.prevent @drop.prevent="onDrop"
  >
    <h2 id="upload-title" class="mb-1.5">{{ t('upload.title') }}</h2>

    <div v-if="store.status === 'loading'" class="flex grow flex-col justify-center gap-2">
      <p class="font-semibold">{{ step }}</p>
      <div
        class="h-2 overflow-hidden rounded-md bg-line" role="progressbar" :aria-label="step"
        aria-valuemin="0" aria-valuemax="100" :aria-valuenow="Math.round(ratio * 100)" :aria-valuetext="percent(ratio)"
      >
        <div class="h-full rounded-md bg-primary transition-[width] duration-300" :style="{ width: `${Math.max(3, ratio * 100)}%` }" />
      </div>
    </div>

    <template v-else>
      <i18n-t
        v-if="store.analysis" keypath="upload.loaded" tag="p" scope="global"
        class="mb-2 truncate text-sm font-bold" :title="store.analysis.name ?? store.fileName ?? ''"
      >
        <template #name><em class="font-normal">{{ store.analysis.name ?? store.fileName ?? '' }}</em></template>
      </i18n-t>
      <RouteSummary />
      <div v-if="store.analysis" class="relative flex gap-2">
        <button type="button" class="btn btn-plain flex-1 px-2 text-sm whitespace-nowrap" :aria-label="t('upload.change')" :title="t('upload.change')" @click="input?.click()">
          <AppIcon name="file" />{{ t('upload.changeShort') }}
        </button>
        <OfflineMenu class="flex-1" />
      </div>
      <template v-else>
        <button type="button" class="btn btn-main" @click="input?.click()"><AppIcon name="file" />{{ t('upload.choose') }}</button>
        <button v-if="offline.saved" type="button" class="btn btn-plain mt-2 px-2 text-sm" @click="offline.open()">{{ t('offline.openSaved') }}</button>
        <button type="button" class="btn-text min-h-10 text-sm font-semibold" @click="example">{{ t('upload.example') }}</button>
      </template>
      <div v-if="error" role="alert" class="mt-1 rounded-md bg-panel p-3 text-sm ring-2 ring-level-3">
        <p>{{ error }}</p>
        <p v-if="store.analysis" class="mt-1">{{ t('upload.previousKept') }}</p>
      </div>
    </template>

    <input ref="input" type="file" accept=".gpx,application/gpx+xml" hidden :aria-label="t('upload.choose')" @change="onPick" />

    <p v-if="!store.analysis" class="mt-auto pt-1 text-xs text-ink-soft">{{ t('upload.privacy') }}</p>

    <div v-if="depth > 0" class="pointer-events-none absolute inset-2 z-10 grid place-items-center rounded-md bg-primary p-4 text-center font-bold text-white">
      {{ t('upload.release') }}
    </div>
  </BasePanel>
</template>

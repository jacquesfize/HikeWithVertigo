<script setup lang="ts">
import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import type { EquipmentTip as Tip, SectionScene } from '@/core/types'
import { setCapture } from '@/exports/captures'
import { useFormat } from '@/i18n/format'
import { useSettings } from '@/stores/settings'
import { useTrek } from '@/stores/trek'
import AppIcon from './AppIcon.vue'
import EquipmentTip from './EquipmentTip.vue'
import SceneFrame, { type SceneError } from './SceneFrame.vue'
import SegmentedControl from './SegmentedControl.vue'

type Mode = 'orbit' | 'walk'
const store = useTrek()
const settings = useSettings()
const { t, length, level } = useFormat()

const host = ref<HTMLElement | null>(null)
const scene = shallowRef<SectionScene | null>(null)
const loading = ref(false)
const tip = shallowRef<Tip | null>(null)
const error = ref<SceneError | null>(null)
const mode = ref<Mode>('orbit')
const playing = ref(false)
const ratio = ref(0)
/** Asked once per visit, before the first eye-level view. */
const warned = ref(false)
const asking = ref(false)
let gone = false
let timer = 0

const index = computed(() => store.sections.findIndex((s) => s.id === store.selected?.id))
const views = computed(() => [
  { value: 'orbit' as const, label: t('preview.orbit') },
  { value: 'walk' as const, label: t('preview.walk') },
])
const view = computed<Mode>({
  get: () => (asking.value ? 'walk' : mode.value),
  set(next) {
    if (next === 'walk' && !warned.value) asking.value = true
    else setMode(next)
  },
})

function setMode(next: Mode) {
  asking.value = false
  mode.value = next
  playing.value = false
  scene.value?.pause()
  scene.value?.setMode(next)
}
function startWalk() {
  warned.value = true
  setMode('walk')
}
function toggle() {
  playing.value = !playing.value
  if (playing.value) scene.value?.play()
  else scene.value?.pause()
}
function seek(e: Event) {
  ratio.value = Number((e.target as HTMLInputElement).value)
  scene.value?.seek(ratio.value)
}

async function create() {
  const { createSectionScene } = await import('@/three/section')
  if (gone || scene.value || !host.value) return
  const created = createSectionScene(host.value, {
    onSelect: store.select,
    onLoading: (l) => (loading.value = l),
    onError: (kind) => (error.value = kind),
    onEquipment: (e) => (tip.value = e),
    onWalk(r, p) {
      ratio.value = r
      playing.value = p
    },
  })
  scene.value = created
  await created.setLayer(settings.layer)
}

async function show() {
  clearTimeout(timer)
  const { analysis, scored, selected } = store
  if (!analysis || !scored || !selected) return setCapture('preview', null)
  error.value = null
  try {
    if (!scene.value) await create()
    await scene.value?.show(analysis, scored, selected)
  } catch {
    if (selected === store.selected) error.value ??= scene.value ? 'terrain' : 'webgl'
    return
  }
  const ready = scene.value
  if (!gone && ready && store.selected && (error.value as SceneError | null) !== 'webgl') setCapture('preview', () => ready.capture())
}

// A new section always opens from afar: nobody lands on a ledge unasked.
watch([() => store.analysis, () => store.selected?.id], () => {
  setMode('orbit')
  ratio.value = 0
  void show()
}, { immediate: true, flush: 'post' })
// Sliders only recolour the same section: wait until they rest.
watch(() => store.scored, () => {
  clearTimeout(timer)
  timer = window.setTimeout(show, 300)
})
watch(() => settings.layer, (layer) => {
  if (error.value === 'tiles') error.value = null
  scene.value?.setLayer(layer).catch(() => (error.value = 'tiles'))
})
onBeforeUnmount(() => {
  gone = true
  clearTimeout(timer)
  setCapture('preview', null)
  scene.value?.dispose()
})
</script>

<template>
  <SceneFrame :title="t('preview.title')" :empty="!store.selected" :loading="loading" :error="error" @retry="show" @dismiss="error = null">
    <template #host><div ref="host" class="scene-host absolute inset-0" :class="{ invisible: !store.selected }" /></template>
    <template #empty>
      <p class="max-w-[30ch] text-lg/snug font-semibold">
        {{ !store.analysis ? t('preview.empty') : store.sections.length ? t('preview.choose') : t('detail.noneTitle') }}
      </p>
    </template>

    <div class="absolute inset-x-2.5 top-2.5 flex flex-wrap items-start justify-between gap-2">
      <div class="chip flex items-center">
        <button type="button" class="btn btn-round" :disabled="store.sections.length < 2" :aria-label="t('preview.previous')" @click="store.selectNext(-1)"><AppIcon name="previous" /></button>
        <p v-if="store.selected" class="px-1 text-center text-sm leading-tight" aria-live="polite">
          <span class="block font-bold">{{ t('preview.current', { n: index + 1, total: store.sections.length }) }}</span>
          {{ level(store.selected.level) }}
        </p>
        <button type="button" class="btn btn-round" :disabled="store.sections.length < 2" :aria-label="t('preview.next')" @click="store.selectNext(1)"><AppIcon name="next" /></button>
      </div>
      <SegmentedControl v-model="view" class="chip text-sm" :legend="t('preview.view')" :options="views" />
    </div>

    <div v-if="asking" class="chip absolute top-1/2 left-1/2 z-10 w-[min(24rem,calc(100%-1.5rem))] -translate-1/2 p-5" role="group" aria-labelledby="walk-title">
      <h3 id="walk-title" class="font-bold">{{ t('preview.noticeTitle') }}</h3>
      <p class="mt-1 mb-4 text-sm">{{ t('preview.noticeText') }}</p>
      <div class="flex flex-wrap gap-2">
        <button type="button" class="btn btn-main" @click="startWalk">{{ t('preview.noticeStart') }}</button>
        <button type="button" class="btn btn-text" @click="setMode('orbit')">{{ t('preview.noticeStay') }}</button>
      </div>
    </div>

    <div v-if="mode === 'walk' && store.selected" class="chip absolute inset-x-2.5 bottom-8 flex items-center gap-2 pr-4">
      <button type="button" class="btn btn-round" :aria-label="playing ? t('preview.pause') : t('preview.play')" @click="toggle">
        <AppIcon :name="playing ? 'pause' : 'play'" />
      </button>
      <input
        class="slider" type="range" min="0" max="1" step="0.005" :value="ratio" :style="{ '--fill': `${ratio * 100}%` }"
        :aria-label="t('preview.position')"
        :aria-valuetext="t('preview.positionValue', { done: length(ratio * store.selected.length), total: length(store.selected.length) })"
        @input="seek"
      />
      <span class="shrink-0 text-sm font-semibold" aria-hidden="true">{{ length(ratio * store.selected.length) }}</span>
    </div>
    <EquipmentTip v-if="tip" :tip="tip" />
  </SceneFrame>
</template>

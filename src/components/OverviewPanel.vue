<script setup lang="ts">
import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import type { EquipmentTip as Tip, Level, MapLayer, OverviewScene, TrekAnalysis } from '@/core/types'
import { setCapture } from '@/exports/captures'
import { useFormat } from '@/i18n/format'
import { useSettings } from '@/stores/settings'
import { useTrek } from '@/stores/trek'
import AppIcon from './AppIcon.vue'
import EquipmentTip from './EquipmentTip.vue'
import LevelMark from './LevelMark.vue'
import SceneFrame, { type SceneError } from './SceneFrame.vue'
import SegmentedControl from './SegmentedControl.vue'

const LEGEND: Level[] = [4, 3, 2, 1]
const store = useTrek()
const settings = useSettings()
const { t, level } = useFormat()

const host = ref<HTMLElement | null>(null)
const scene = shallowRef<OverviewScene | null>(null)
/** The trek the scene has finished loading. */
const shown = shallowRef<TrekAnalysis | null>(null)
const loading = ref(false)
const tip = shallowRef<Tip | null>(null)
const error = ref<SceneError | null>(null)
let gone = false
let picked = false

const layers = computed(() =>
  (['ign', 'photo', 'osm'] as MapLayer[]).map((value) => ({ value, label: t(`map.layer.${value}`) })),
)

async function create() {
  const { createOverviewScene } = await import('@/three/overview')
  if (gone || scene.value || !host.value) return
  const created = createOverviewScene(host.value, {
    onSelect: store.select,
    onLoading: (l) => (loading.value = l),
    onError: (kind) => (error.value = kind),
    onEquipment: (e) => (tip.value = e),
  })
  scene.value = created
  await created.setLayer(settings.layer)
}

async function show() {
  const trek = store.analysis
  shown.value = null
  error.value = null
  setCapture('map', null)
  if (!trek) return
  try {
    if (!scene.value) await create()
    await scene.value?.setTrek(trek)
  } catch {
    if (trek === store.analysis) error.value ??= scene.value ? 'terrain' : 'webgl'
    return
  }
  const ready = scene.value
  if (gone || !ready || trek !== store.analysis || (error.value as SceneError | null) === 'webgl') return
  shown.value = trek
  if (store.scored) ready.setLevels(store.scored)
  // Opens on the whole trail; the camera only moves once a section is picked
  picked = false
  setCapture('map', () => ready.capture())
}

watch(() => store.analysis, show, { immediate: true, flush: 'post' })
watch(() => store.scored, (scored) => { if (scored && shown.value) scene.value?.setLevels(scored) })
watch(() => store.picks, () => {
  if (!shown.value) return
  picked = true
  scene.value?.select(store.selected)
})
watch(() => store.selected?.id, () => { if (shown.value && picked) scene.value?.select(store.selected) })
watch(() => store.visited, (place) => { if (shown.value && place) scene.value?.visit(place.index) })
watch(() => store.hovered, (i) => { if (shown.value) scene.value?.hover(i) })
watch(() => settings.layer, (layer) => {
  if (error.value === 'tiles') error.value = null
  scene.value?.setLayer(layer).catch(() => (error.value = 'tiles'))
})
onBeforeUnmount(() => {
  gone = true
  setCapture('map', null)
  scene.value?.dispose()
})
</script>

<template>
  <SceneFrame :title="t('map.title')" :empty="!store.analysis" :loading="loading" :error="error" @retry="show" @dismiss="error = null">
    <template #host><div ref="host" class="scene-host absolute inset-0" /></template>
    <template #empty>
      <h2 class="max-w-[16ch] text-[2rem]/[1.1] font-extrabold tracking-tight">{{ t('map.emptyTitle') }}</h2>
      <p class="mt-3 max-w-[40ch] font-medium">{{ t('map.emptyText') }}</p>
    </template>

    <div class="absolute inset-x-2.5 top-2.5 flex items-start justify-between gap-2">
      <SegmentedControl v-model="settings.layer" class="layers chip text-sm" :legend="t('map.layers')" :options="layers" />
      <button
        v-if="store.selected || store.visited" type="button" class="btn btn-round chip" :aria-label="t('map.whole')" :title="t('map.whole')"
        @click="store.select(null)"
      ><AppIcon name="whole" /></button>
    </div>
    <ul class="chip absolute bottom-2.5 left-2.5 flex flex-col gap-0.5 rounded-md px-3 py-2 text-xs font-semibold" :aria-label="t('map.legend')">
      <li v-for="l in LEGEND" :key="l" class="flex items-center gap-2"><LevelMark :level="l" />{{ level(l) }}</li>
    </ul>
    <EquipmentTip v-if="tip" :tip="tip" />
  </SceneFrame>
</template>

<style scoped>
.layers { white-space: nowrap; }
@media (width < 26rem) {
  .layers { font-size: 0.8125rem; }
  .layers :deep(span) { padding-inline: 0.625rem; }
}
</style>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import type { EquipmentTip as Tip, WalkScene } from '@/core/types'
import { useFormat } from '@/i18n/format'
import { useSettings } from '@/stores/settings'
import { useTrek } from '@/stores/trek'
import AppIcon from './AppIcon.vue'
import EquipmentTip from './EquipmentTip.vue'
import SceneFrame, { type SceneError } from './SceneFrame.vue'

/** The selected section seen while walking on it. Lies over the map, which waits underneath. */
const props = defineProps<{ /** Sample to start from; the start of the section by default. */ from?: number }>()
defineEmits<{ close: [] }>()
const store = useTrek()
const settings = useSettings()
const { t, length } = useFormat()

const host = ref<HTMLElement | null>(null)
const back = ref<HTMLButtonElement | null>(null)
const scene = shallowRef<WalkScene | null>(null)
const loading = ref(false)
const tip = shallowRef<Tip | null>(null)
const error = ref<SceneError | null>(null)
const playing = ref(false)
const ratio = ref(0)
/** Nothing to walk on before the terrain is there. */
const ready = ref(false)
let gone = false
let timer = 0

function toggle() {
  if (playing.value) scene.value?.pause()
  else scene.value?.play()
}
const seek = (e: Event) => scene.value?.seek(Number((e.target as HTMLInputElement).value))

async function show() {
  clearTimeout(timer)
  const { analysis, scored, selected } = store
  if (!analysis || !scored || !selected) return
  error.value = null
  try {
    if (!scene.value) {
      const { createWalkScene } = await import('@/three/walkScene')
      if (gone || scene.value || !host.value) return
      scene.value = createWalkScene(host.value, {
        onLoading: (l) => (loading.value = l),
        onError: (kind) => (error.value = kind),
        onEquipment: (e) => (tip.value = e),
        onWalk(r, p) {
          ratio.value = r
          playing.value = p
          ready.value = true
        },
      })
      await scene.value.setLayer(settings.layer)
    }
    const from = props.from === undefined ? 0 : (analysis.samples[props.from]!.dist - selected.startDist) / (selected.length || 1)
    await scene.value.show(analysis, scored, selected, Math.min(1, Math.max(0, from)))
  } catch {
    error.value ??= scene.value ? 'terrain' : 'webgl'
  }
}

onMounted(() => {
  back.value?.focus({ preventScroll: true })
  void show()
})
// Sliders only recolour the same section: wait until they rest.
watch(() => store.scored, () => {
  clearTimeout(timer)
  timer = window.setTimeout(show, 300)
})
onBeforeUnmount(() => {
  gone = true
  clearTimeout(timer)
  scene.value?.dispose()
})
</script>

<template>
  <SceneFrame class="absolute! inset-0 z-20 min-h-0! rounded-none! border-0!" :title="t('walk.title')" :empty="false" :loading="loading" :error="error" @retry="show" @dismiss="error = null">
    <template #host><div ref="host" class="scene-host absolute inset-0" /></template>

    <button ref="back" type="button" class="btn btn-plain absolute top-2.5 left-2.5 text-sm" @click="$emit('close')"><AppIcon name="previous" />{{ t('walk.back') }}</button>
    <div v-if="store.selected" class="chip absolute inset-x-2.5 bottom-8 flex items-center gap-2 pr-4">
      <button type="button" class="btn btn-round" :disabled="!ready" :aria-label="playing ? t('walk.pause') : t('walk.play')" @click="toggle">
        <AppIcon :name="playing ? 'pause' : 'play'" />
      </button>
      <input
        class="slider" type="range" min="0" max="1" step="0.005" :disabled="!ready" :value="ratio" :style="{ '--fill': `${ratio * 100}%` }"
        :aria-label="t('walk.position')"
        :aria-valuetext="t('walk.positionValue', { done: length(ratio * store.selected.length), total: length(store.selected.length) })"
        @input="seek"
      />
      <span class="shrink-0 text-sm font-semibold" aria-hidden="true">{{ length(ratio * store.selected.length) }}</span>
    </div>
    <EquipmentTip v-if="tip" :tip="tip" />
  </SceneFrame>
</template>

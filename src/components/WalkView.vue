<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import type { EquipmentTip as Tip, WalkScene } from '@/core/types'
import { useFormat } from '@/i18n/format'
import { useSettings } from '@/stores/settings'
import { useTrek } from '@/stores/trek'
import AppIcon from './AppIcon.vue'
import EquipmentTip from './EquipmentTip.vue'
import SceneFrame, { type SceneError } from './SceneFrame.vue'

/** The selected section seen while walking on it, and the trail around it. Lies over the map, which waits underneath. */
const props = defineProps<{ /** Sample to start from; the start of the section by default. */ from?: number }>()
defineEmits<{ close: [] }>()
const store = useTrek()
const settings = useSettings()
const { t, length, km } = useFormat()

const host = ref<HTMLElement | null>(null)
const back = ref<HTMLButtonElement | null>(null)
const scene = shallowRef<WalkScene | null>(null)
const loading = ref(false)
const tip = shallowRef<Tip | null>(null)
const error = ref<SceneError | null>(null)
const playing = ref(false)
/** Metres along the trail; unknown before the terrain is there. */
const dist = ref<number | null>(null)
const atEnd = ref(false)
const ready = computed(() => dist.value !== null)
/** Metres walked in the chosen section, which the slider covers; the walk itself may go past it. */
const done = computed(() => {
  const s = store.selected
  return s && dist.value !== null ? Math.min(s.length, Math.max(0, dist.value - s.startDist)) : 0
})
const ratio = computed(() => done.value / (store.selected?.length || 1))
const place = computed(() => {
  const d = dist.value
  const chosen = store.selected
  if (d === null || !chosen) return ''
  const within = (s: typeof chosen) => d >= s.startDist && d <= s.endDist
  const section = within(chosen) ? chosen : store.sections.find(within)
  const where = section
    ? t('walk.inSection', { n: store.sections.findIndex((s) => s.id === section.id) + 1, done: length(d - section.startDist), total: length(section.length) })
    : t('walk.outside', { km: km(d) })
  return atEnd.value ? `${where} · ${t('walk.trailEnd')}` : where
})
let gone = false
let timer = 0

function toggle() {
  if (playing.value) scene.value?.pause()
  else scene.value?.play()
}
function seek(e: Event) {
  const s = store.selected
  if (s) scene.value?.seek(s.startDist + Number((e.target as HTMLInputElement).value) * s.length)
}

const STEPS = [
  { direction: 1, icon: 'forward', label: 'walk.forward' },
  { direction: -1, icon: 'backward', label: 'walk.backward' },
] as const
let byKey = false
function press(direction: 1 | -1) {
  error.value = null
  scene.value?.move(direction)
}
function letGo() {
  scene.value?.move(0)
  byKey = false
}
/** Makes a few steps. */
function stepOnce(direction: 1 | -1) {
  press(direction)
  letGo()
}
const KEYS: Record<string, 1 | -1> = { ArrowUp: 1, ArrowDown: -1 }
function onKey(e: KeyboardEvent) {
  const direction = KEYS[e.key]
  // The slider has its own use for the arrows
  if (!direction || e.ctrlKey || e.metaKey || e.altKey || e.target instanceof HTMLInputElement) return
  e.preventDefault()
  if (e.repeat || !ready.value) return
  press(direction)
  byKey = true
}
/** The key would be released elsewhere. */
const onFocusOut = () => { if (byKey) letGo() }
const onKeyUp = (e: KeyboardEvent) => { if (KEYS[e.key]) letGo() }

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
        onWalk(d, p, end) {
          dist.value = d
          playing.value = p
          atEnd.value = end
        },
      })
      await scene.value.setLayer(settings.layer)
    }
    const from = dist.value ?? (props.from === undefined ? selected.startDist : analysis.samples[props.from]!.dist)
    await scene.value.show(analysis, scored, selected, Math.min(selected.endDist, Math.max(selected.startDist, from)))
  } catch {
    error.value ??= scene.value ? 'terrain' : 'webgl'
  }
}

onMounted(() => {
  window.addEventListener('blur', letGo)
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
  window.removeEventListener('blur', letGo)
  clearTimeout(timer)
  scene.value?.dispose()
})
</script>

<template>
  <SceneFrame class="absolute! inset-0 z-20 min-h-0! rounded-none! border-0!" :title="t('walk.title')" :empty="false" :loading="loading" :error="error" @retry="show" @dismiss="error = null" @keydown="onKey" @keyup="onKeyUp" @focusout="onFocusOut">
    <template #host><!-- Focusable by a click, so that the arrow keys still work after looking around. -->
    <div ref="host" class="scene-host absolute inset-0 outline-none" tabindex="-1" /></template>

    <button ref="back" type="button" class="btn btn-plain absolute top-2.5 left-2.5 text-sm" @click="$emit('close')"><AppIcon name="previous" />{{ t('walk.back') }}</button>
    <div v-if="store.selected" class="chip absolute inset-x-2.5 bottom-8 flex flex-wrap items-center gap-x-2 sm:flex-nowrap sm:pr-4">
      <!-- The arrows to walk by hand are drawn in the scene. These serve screen readers and the Tab key, and show only when reached. -->
      <button
        v-for="step in STEPS" :key="step.icon" type="button" class="btn btn-round not-focus-visible:sr-only" :disabled="!ready" :aria-label="t(step.label)"
        @click="stepOnce(step.direction)"
      ><AppIcon :name="step.icon" /></button>
      <button type="button" class="btn btn-round" :disabled="!ready" :aria-label="playing ? t('walk.pause') : t('walk.play')" :title="playing ? t('walk.pause') : t('walk.play')" @click="toggle">
        <AppIcon :name="playing ? 'pause' : 'play'" />
      </button>
      <input
        class="slider min-w-0 flex-1 max-sm:mr-2" type="range" min="0" max="1" step="0.005" :disabled="!ready" :value="ratio" :style="{ '--fill': `${ratio * 100}%` }"
        :aria-label="t('walk.position')" :aria-valuetext="place" @input="seek"
      />
      <span class="shrink-0 text-sm font-semibold tabular-nums max-sm:order-first max-sm:w-full max-sm:px-2 max-sm:pt-1" data-testid="walk-place">{{ place || '\u00a0' }}</span>
    </div>
    <EquipmentTip v-if="tip" :tip="tip" />
  </SceneFrame>
</template>

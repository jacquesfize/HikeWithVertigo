<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import type { EquipmentTip as Tip, Level, MapLayer, OverviewScene, Spot, TrekAnalysis } from '@/core/types'
import { canCapture, setCapture } from '@/exports/captures'
import { useExports } from '@/exports/useExports'
import { useFormat } from '@/i18n/format'
import { useSettings } from '@/stores/settings'
import { useTrek } from '@/stores/trek'
import AppIcon from './AppIcon.vue'
import type { LabelArea } from './labels'
import EmptyTrail from './EmptyTrail.vue'
import ElevationProfile from './ElevationProfile.vue'
import EquipmentTip from './EquipmentTip.vue'
import { useFullscreen } from './fullscreen'
import LevelMark from './LevelMark.vue'
import SceneFrame, { type SceneError } from './SceneFrame.vue'
import SegmentedControl from './SegmentedControl.vue'
import SpotLabels from './SpotLabels.vue'
import WalkView from './WalkView.vue'

const LEGEND: Level[] = [4, 3, 2, 1]
const store = useTrek()
const settings = useSettings()
const { t, level } = useFormat()
const { expanded, enter, leave } = useFullscreen()
const { busy, failed: imageFailed, saveImage } = useExports()

const host = ref<HTMLElement | null>(null)
const scene = shallowRef<OverviewScene | null>(null)
/** The trek the scene has finished loading. */
const shown = shallowRef<TrekAnalysis | null>(null)
const loading = ref(false)
const tip = shallowRef<Tip | null>(null)
const error = ref<SceneError | null>(null)
const spots = shallowRef<{ sections: Spot[]; trail: { x: number; y: number }[] }>({ sections: [], trail: [] })
const showProfile = ref(true)
/** A phone held sideways has no room for the map, its buttons and the profile: it starts folded there. */
const lowScreen = matchMedia('(height < 30rem)')
const low = ref(lowScreen.matches)
const onLow = () => { low.value = lowScreen.matches }
lowScreen.addEventListener('change', onLow)
let profileBefore = true
watch(() => expanded.value && low.value, (tight) => {
  if (tight) profileBefore = showProfile.value
  showProfile.value = tight ? false : profileBefore
})
/** The eye-level view opens on request only, after a warning shown once per visit. */
const walk = ref<'closed' | 'asking' | 'open'>('closed')
let warned = false
const walkButton = ref<HTMLButtonElement | null>(null)
/** Panels lying over the map: the view is centred in what they leave free. */
const head = ref<HTMLElement | null>(null)
const bar = ref<HTMLElement | null>(null)
const foot = ref<HTMLElement | null>(null)
/** Column of buttons on the right: it only takes a corner, so it does not move the centre. */
const tools = ref<HTMLElement | null>(null)
const free = shallowRef<LabelArea>({ left: 8, top: 60, right: 300, bottom: 300 })
let gone = false
let picked = false

const layers = computed(() =>
  (['ign', 'photo', 'osm'] as MapLayer[]).map((value) => ({ value, label: t(`map.layer.${value}`) })),
)

const index = computed(() => store.sections.findIndex((s) => s.id === store.selected?.id))

function measure() {
  if (!host.value) return
  const { clientWidth: width, clientHeight: height } = host.value
  // Layout sizes: they do not move with the page
  const top = bar.value && head.value ? head.value.offsetTop + bar.value.offsetHeight : 0
  const column = tools.value
  const taken = column && head.value
    ? { x: head.value.offsetLeft + column.offsetLeft, y: head.value.offsetTop + column.offsetTop, width: column.offsetWidth, height: column.offsetHeight }
    : undefined
  const bottom = foot.value ? height - foot.value.offsetTop : 0
  free.value = { left: 8, top: top + 6, right: width - 8, bottom: height - bottom - 6, taken }
  scene.value?.setInsets(top, bottom)
}
const observer = new ResizeObserver(measure)
watch([host, bar, foot, tools], (elements) => {
  observer.disconnect()
  for (const e of elements) if (e) observer.observe(e)
}, { flush: 'post' })

const openWalk = () => { walk.value = warned ? 'open' : 'asking' }
function startWalk() {
  warned = true
  walk.value = 'open'
}
async function closeWalk() {
  walk.value = 'closed'
  await nextTick()
  walkButton.value?.focus({ preventScroll: true })
}

async function create() {
  const { createOverviewScene } = await import('@/three/overview')
  if (gone || scene.value || !host.value) return
  const created = createOverviewScene(host.value, {
    onSelect: store.select,
    onLoading: (l) => (loading.value = l),
    onError: (kind) => (error.value = kind),
    onEquipment: (e) => (tip.value = e),
    onSpots: (sections, trail) => (spots.value = { sections, trail }),
  })
  scene.value = created
  measure()
  created.setContours(settings.contours)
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
// Another section always opens from afar: nobody lands on a ledge unasked.
watch([() => store.analysis, () => store.selected?.id], () => { walk.value = 'closed' })
watch(() => store.visited, (place) => { if (shown.value && place) scene.value?.visit(place.from, place.to) })
watch(() => store.hovered, (i) => { if (shown.value) scene.value?.hover(i) })
watch(() => settings.layer, (layer) => {
  if (error.value === 'tiles') error.value = null
  scene.value?.setLayer(layer).catch(() => (error.value = 'tiles'))
})
watch(() => settings.contours, (shown) => scene.value?.setContours(shown))
onBeforeUnmount(() => {
  gone = true
  lowScreen.removeEventListener('change', onLow)
  void leave()
  observer.disconnect()
  setCapture('map', null)
  scene.value?.dispose()
})
</script>

<template>
  <SceneFrame :class="{ expanded }" :title="t('map.title')" :empty="!store.analysis" :loading="loading" :error="error" @retry="show" @dismiss="error = null">
    <template #host><div ref="host" class="scene-host absolute inset-0" /></template>
    <template #empty>
      <EmptyTrail class="order-last mt-auto h-40 w-full sm:absolute sm:h-auto sm:inset-x-0 sm:bottom-0" />
      <div class="relative p-5 sm:p-7">
        <h2 class="max-w-[16ch] text-[2rem]/[1.1] font-extrabold tracking-tight">{{ t('map.emptyTitle') }}</h2>
        <p class="mt-3 max-w-[40ch] font-medium">{{ t('map.emptyText') }}</p>
        <p class="mt-3 max-w-[40ch] text-sm">{{ t('brand.caution') }}</p>
      </div>
    </template>

    <SpotLabels :spots="spots.sections" :trail="spots.trail" :area="free" />

    <div ref="head" class="pointer-events-none absolute inset-x-2.5 top-2.5 flex items-start gap-2 max-sm:gap-1.5">
      <div ref="bar" class="flex min-w-0 grow flex-wrap items-start gap-2 *:pointer-events-auto">
      <SegmentedControl v-model="settings.layer" class="layers chip text-sm" :legend="t('map.layers')" :options="layers" />
      <div v-if="store.sections.length" class="steps chip order-last flex items-center sm:order-none">
        <button type="button" class="btn btn-round" :disabled="store.sections.length < 2" :aria-label="t('passage.previous')" @click="store.selectNext(-1)"><AppIcon name="previous" /></button>
        <p class="px-1 text-center text-sm font-bold" aria-live="polite">
          {{ store.selected ? t('passage.current', { n: index + 1, total: store.sections.length }) : t('passage.count', { n: store.sections.length }, store.sections.length) }}
        </p>
        <button type="button" class="btn btn-round" :disabled="store.sections.length < 2" :aria-label="t('passage.next')" @click="store.selectNext(1)"><AppIcon name="next" /></button>
        <button v-if="store.selected" ref="walkButton" type="button" class="walk btn-text" @click="openWalk"><AppIcon name="walk" /><span>{{ t('walk.open') }}</span></button>
      </div>
        <p v-if="imageFailed" class="chip order-last basis-full px-3 py-2 text-sm" role="alert">{{ t('exports.failed') }}</p>
      </div>
      <!-- The button that comes and goes is last, so that the others never move. -->
      <div ref="tools" class="flex flex-none flex-col gap-2 *:pointer-events-auto max-sm:gap-1">
        <button
          v-if="store.analysis" type="button" class="btn btn-round chip image" :disabled="!canCapture || busy" :aria-label="t('exports.image')"
          :title="canCapture ? t('exports.image') : t('exports.needScene')" @click="saveImage"
        ><AppIcon name="image" /></button>
        <button
          v-if="store.analysis" type="button" class="btn btn-round chip toggle" :aria-pressed="settings.contours" :aria-label="t('map.contours')"
          :title="t('map.contoursHint')" @click="settings.contours = !settings.contours"
        ><AppIcon name="contours" /></button>
        <button
          v-if="store.analysis" type="button" class="btn btn-round chip" :aria-label="expanded ? t('map.leaveFullscreen') : t('map.fullscreen')"
          :title="expanded ? t('map.leaveFullscreen') : t('map.fullscreen')" @click="expanded ? leave() : enter()"
        ><AppIcon :name="expanded ? 'fullscreenExit' : 'fullscreen'" /></button>
        <button
          v-if="store.selected || store.visited" type="button" class="btn btn-round chip" :aria-label="t('map.whole')" :title="t('map.whole')"
          @click="store.select(null)"
        ><AppIcon name="whole" /></button>
      </div>
    </div>

    <div v-if="store.analysis && store.scored" ref="foot" class="chip absolute inset-x-2.5 bottom-7 px-2 pb-1" data-testid="map-profile">
      <div class="flex items-center gap-2">
        <ul class="flex grow flex-wrap gap-x-3 pl-1 text-xs font-semibold max-sm:gap-x-2" :aria-label="t('map.legend')">
          <li v-for="l in LEGEND" :key="l" class="flex items-center gap-1"><LevelMark :level="l" />{{ level(l) }}</li>
        </ul>
        <button
          type="button" class="btn btn-round" :aria-expanded="showProfile" :aria-label="showProfile ? t('map.hideProfile') : t('map.showProfile')"
          :title="showProfile ? t('map.hideProfile') : t('map.showProfile')" @click="showProfile = !showProfile"
        ><AppIcon name="down" :class="{ 'rotate-180': !showProfile }" /></button>
      </div>
      <ElevationProfile
        v-if="showProfile" class="h-32 lg:h-38" :trek="store.analysis" :scored="store.scored" :selected-id="store.selected?.id" :hovered="store.hovered"
        @select="store.select" @hover="store.hovered = $event" @visit="store.visit"
      />
    </div>

    <div v-if="walk === 'asking'" class="chip absolute top-1/2 left-1/2 z-10 w-[min(24rem,calc(100%-1.5rem))] -translate-1/2 p-5" role="group" aria-labelledby="walk-title">
      <h3 id="walk-title" class="font-bold">{{ t('walk.noticeTitle') }}</h3>
      <p class="mt-1 mb-4 text-sm">{{ t('walk.noticeText') }}</p>
      <div class="flex flex-wrap gap-2">
        <button type="button" class="btn btn-main" @click="startWalk"><AppIcon name="walk" />{{ t('walk.noticeStart') }}</button>
        <button type="button" class="btn btn-text" @click="closeWalk">{{ t('walk.noticeStay') }}</button>
      </div>
    </div>
    <WalkView v-if="walk === 'open'" @close="closeWalk" />
    <EquipmentTip v-if="tip" :tip="tip" />
  </SceneFrame>
</template>

<style scoped>
/* Above everything else on the page. Its usual smallest height would overflow a phone held sideways. */
.expanded { position: fixed; inset: 0; z-index: 40; min-height: 0; border: 0; border-radius: 0; }
.layers { white-space: nowrap; }
/* As tall as the others for a finger, but this line must fit on a phone. */
.steps .btn-round { width: 2.5rem; }
@media (width < 23.4rem) { .steps .btn-round { width: 2rem; } }
.image:disabled { opacity: 1; }
.toggle[aria-pressed='true'] { border-color: var(--color-primary-dark); background: var(--color-primary); color: #fff; }
.toggle[aria-pressed='true']:hover { background: var(--color-primary-hover); }
.walk { display: flex; align-items: center; gap: 0.25rem; min-height: 2.5rem; padding-inline: 0.5rem 0.75rem; border-left: 1px solid var(--color-line); font-size: 0.875rem; font-weight: 700; }
@media (width < 26rem) {
  .walk { padding-inline: 0.25rem 0.375rem; }
  .layers { font-size: 0.8125rem; }
  .layers :deep(span) { padding-inline: 0.625rem; }
}
</style>

<script setup lang="ts">
import { computed, nextTick, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import type { Spot } from '@/core/types'
import { useTrek } from '@/stores/trek'
import { placeLabels, type LabelArea } from './labels'
import SpotLabel from './SpotLabel.vue'

/** What makes each section difficult, written beside it on the 3D map. */
const props = defineProps<{ spots: Spot[]; trail: { x: number; y: number }[]; area: LabelArea }>()
const store = useTrek()
const { locale } = useI18n()

const root = ref<HTMLElement | null>(null)
const sizes = shallowRef(new Map<string, { width: number; height: number }>())

/** Hidden copies of the full labels are measured: the text depends on the language and settings. */
async function measure() {
  await nextTick()
  const copies = root.value?.querySelectorAll<HTMLElement>('[data-size]') ?? []
  sizes.value = new Map([...copies].map((e) => [e.dataset.size!, { width: e.offsetWidth, height: e.offsetHeight }]))
}
watch([() => store.sections, () => store.selected?.id, locale, () => props.area.right], measure, { immediate: true })
void document.fonts?.ready.then(measure)

const labels = computed(() => {
  const spots = new Map(props.spots.map((s) => [s.id, s]))
  const list = store.sections.flatMap((section, i) => {
    const spot = spots.get(section.id)
    const size = sizes.value.get(section.id)
    const selected = section.id === store.selected?.id
    return spot?.visible && size ? [{ section, n: i + 1, spot, size, selected }] : []
  }).sort((a, b) => Number(b.selected) - Number(a.selected) || b.section.peakScore - a.section.peakScore)
  const placed = placeLabels(list.map((l) => ({ id: l.section.id, x: l.spot.x, y: l.spot.y, ...l.size, pinned: l.selected })), props.area, props.trail)
  return list.flatMap((l) => {
    const box = placed.get(l.section.id)
    if (!box) return []
    // The stem joins the closest point of the label
    const end = {
      x: Math.max(box.x + 6, Math.min(l.spot.x, box.x + box.width - 6)),
      y: Math.max(box.y + 6, Math.min(l.spot.y, box.y + box.height - 6)),
    }
    return [{ ...l, box, end }]
  })
})
</script>

<template>
  <!-- Hidden from screen readers and the keyboard: the list of sections says the same. -->
  <div ref="root" class="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true" data-testid="spot-labels">
    <svg class="absolute inset-0 size-full">
      <g v-for="l in labels" :key="l.section.id">
        <path :d="`M${l.spot.x} ${l.spot.y}L${l.end.x} ${l.end.y}`" stroke="#ffffff" stroke-width="4.5" />
        <path :d="`M${l.spot.x} ${l.spot.y}L${l.end.x} ${l.end.y}`" stroke="#12343b" stroke-width="1.75" />
        <circle :cx="l.spot.x" :cy="l.spot.y" r="3.5" fill="#12343b" stroke="#ffffff" stroke-width="1.5" />
      </g>
    </svg>

    <button
      v-for="l in labels" :key="l.section.id" type="button" tabindex="-1" class="pointer-events-auto absolute top-0 left-0"
      :style="{ transform: `translate(${Math.round(l.box.x)}px, ${Math.round(l.box.y)}px)` }" @click="store.select(l.section.id)"
    ><SpotLabel :section="l.section" :n="l.n" :selected="l.selected" :compact="l.box.compact" /></button>

    <div v-for="(s, i) in store.sections" :key="s.id" class="invisible absolute top-0 left-0" :data-size="s.id">
      <SpotLabel :section="s" :n="i + 1" :selected="s.id === store.selected?.id" />
    </div>
  </div>
</template>

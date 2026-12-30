<script setup lang="ts">
import { computed, nextTick, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import type { Spot } from '@/core/types'
import { useTrek } from '@/stores/trek'
import { keepInside, layoutLabels, type Group, type LabelArea, type Mark } from './labels'
import AppIcon from './AppIcon.vue'
import SpotLabel from './SpotLabel.vue'

/** What makes each section difficult, written beside it on the 3D map. */
const props = defineProps<{ spots: Spot[]; trail: { x: number; y: number }[]; area: LabelArea; /** Adds the walk button to the chosen section. */ walkable: boolean }>()
defineEmits<{ walk: [] }>()
const store = useTrek()
const { t, locale } = useI18n()

const root = ref<HTMLElement | null>(null)
const sizes = shallowRef(new Map<string, { width: number; height: number }>())

/** Hidden copies of the full labels are measured: the text depends on the language and settings. */
async function measure() {
  await nextTick()
  const copies = root.value?.querySelectorAll<HTMLElement>('[data-size]') ?? []
  sizes.value = new Map([...copies].map((e) => [e.dataset.size!, { width: e.offsetWidth, height: e.offsetHeight }]))
}
watch([() => store.sections, () => store.selected?.id, locale, () => props.area.right, () => props.walkable], measure, { immediate: true })
void document.fonts?.ready.then(measure)

/** Under the mouse: a short label shows its criterion without moving the map. */
const pointed = ref<string | null>(null)

/** Fixed, so that nothing has to be measured while the map moves. Wide enough for "24 to 26". */
const shortSize = ({ marks }: Group) => ({ width: marks.length > 1 ? 92 : 58, height: 26 })
/** Labels with their criterion, besides the chosen one. A phone has room for fewer. */
const details = computed(() => (props.area.right - props.area.left < 560 ? 2 : 4))

const labels = computed(() => {
  const spots = new Map(props.spots.map((s) => [s.id, s]))
  const marks = store.sections.flatMap((s, i) => {
    const spot = spots.get(s.id)
    const full = sizes.value.get(s.id)
    return spot?.visible && full ? [{ id: s.id, n: i + 1, x: spot.x, y: spot.y, level: s.level, score: s.peakScore, selected: s.id === store.selected?.id, full }] : []
  })
  return layoutLabels(marks, props.area, props.trail, details.value, shortSize).map(({ group, box }) => {
    // The stem joins the closest point of the label
    const end = {
      x: Math.max(box.x + 6, Math.min(group.x, box.x + box.width - 6)),
      y: Math.max(box.y + 6, Math.min(group.y, box.y + box.height - 6)),
    }
    const [first, last] = [group.marks[0]!, group.marks.at(-1)!]
    const open = box.compact && first === last && pointed.value === group.id
    // Opens over the short label, so that the mouse stays on it
    const shown = open ? { ...keepInside({ ...box, ...first.full }, props.area), compact: false } : box
    return { group, box: shown, end, open, section: store.sections[first.n - 1]!, first, last }
  })
})

/** A group brings the map closer until its sections stand apart. */
function pick({ first, last }: { first: Mark; last: Mark }) {
  pointed.value = null
  if (first === last) store.select(first.id)
  else store.visit(store.sections[first.n - 1]!.peak, store.sections[last.n - 1]!.peak)
}
</script>

<template>
  <!-- Hidden from screen readers and the keyboard, except the walk button: the list of sections says the same. -->
  <div ref="root" class="pointer-events-none absolute inset-0 overflow-hidden" data-testid="spot-labels">
    <svg class="absolute inset-0 size-full" aria-hidden="true">
      <g v-for="l in labels" :key="l.group.id">
        <path :d="`M${l.group.x} ${l.group.y}L${l.end.x} ${l.end.y}`" stroke="#ffffff" stroke-width="4.5" />
        <path :d="`M${l.group.x} ${l.group.y}L${l.end.x} ${l.end.y}`" stroke="#12343b" stroke-width="1.75" />
        <circle :cx="l.group.x" :cy="l.group.y" r="3.5" fill="#12343b" stroke="#ffffff" stroke-width="1.5" />
      </g>
    </svg>

    <div
      v-for="l in labels" :key="l.group.id" class="pointer-events-auto absolute top-0 left-0" :class="{ 'z-10': l.open }"
      :style="{ transform: `translate(${Math.round(l.box.x)}px, ${Math.round(l.box.y)}px)`, ...(l.box.compact && { width: `${l.box.width}px`, height: `${l.box.height}px` }) }"
      @pointerenter="$event.pointerType === 'mouse' && (pointed = l.group.id)" @pointerleave="pointed = null"
    >
      <button type="button" tabindex="-1" class="block size-full" aria-hidden="true" :data-section="l.first === l.last ? l.first.id : ''" @click="pick(l)">
        <SpotLabel
          :section="l.section" :n="l.first.n" :last="l.last.n" :level="l.group.level" :selected="l.group.selected" :compact="l.box.compact"
          :walkable="walkable && l.group.selected"
        />
      </button>
      <button v-if="walkable && l.group.selected" type="button" class="walk" data-walk :aria-label="t('walk.openSection', { n: l.first.n })" @click="$emit('walk')"><AppIcon name="walk" /></button>
    </div>

    <div v-for="(s, i) in store.sections" :key="s.id" class="invisible absolute top-0 left-0" aria-hidden="true" :data-size="s.id">
      <SpotLabel :section="s" :n="i + 1" :selected="s.id === store.selected?.id" :walkable="walkable && s.id === store.selected?.id" />
    </div>
  </div>
</template>

<style scoped>
/* Inside the frame of the label, on its right. */
.walk {
  position: absolute;
  inset: 2px 2px 2px auto;
  display: grid;
  place-items: center;
  width: 2.75rem;
  background: var(--color-primary);
  color: #fff;
}
.walk:active { background: var(--color-primary-dark); }
</style>

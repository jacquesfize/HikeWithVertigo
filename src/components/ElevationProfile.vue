<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, useId } from 'vue'
import { LEVEL_COLORS, LEVEL_WIDTH } from '@/core/config'
import { EQUIPMENT_ICONS, equipmentStretches } from '@/core/equipment'
import type { Level, ScoredTrek, TrekAnalysis } from '@/core/types'
import { useFormat } from '@/i18n/format'
import { levelRuns, linePath, nearestSample, PIN, pinAt, ticks } from './profile'

const props = defineProps<{
  trek: TrekAnalysis
  scored: ScoredTrek
  selectedId?: string | null
  hovered?: number | null
  /** Print version: fixed size, no interaction. */
  fixed?: { width: number; height: number }
}>()
const emit = defineEmits<{ select: [id: string]; hover: [index: number | null]; /** Equipment picked: its sample. */ visit: [index: number] }>()

const LEFT = 58
const RIGHT = 14
const TOP = 26
const BOTTOM = 24

const { t, length, metres, km, plain, level, place } = useFormat()
const uid = useId()
const box = ref<HTMLElement | null>(null)
const measured = ref({ width: 0, height: 0 })
const size = computed(() => props.fixed ?? measured.value)
let observer: ResizeObserver | null = null
onMounted(() => {
  if (props.fixed || !box.value) return
  observer = new ResizeObserver(([entry]) => {
    measured.value = { width: entry!.contentRect.width, height: entry!.contentRect.height }
  })
  observer.observe(box.value)
})
onBeforeUnmount(() => observer?.disconnect())

const samples = computed(() => props.trek.samples)
const total = computed(() => samples.value.at(-1)?.dist || 1)
/** At least 100 m of range, so that a flat walk looks flat. */
const range = computed(() => {
  const { minEle, maxEle } = props.trek.stats
  const pad = Math.max((maxEle - minEle) * 0.06, (100 - (maxEle - minEle)) / 2)
  return { min: minEle - pad, max: maxEle + pad }
})
const base = computed(() => size.value.height - BOTTOM)
const scales = computed(() => {
  const w = size.value.width - LEFT - RIGHT
  const h = base.value - TOP
  const { min, max } = range.value
  return {
    x: (d: number) => LEFT + (d / total.value) * w,
    y: (e: number) => TOP + (1 - (e - min) / (max - min)) * h,
  }
})
const xTicks = computed(() => ticks(0, total.value / 1000, Math.min(10, size.value.width / 80)))
const yTicks = computed(() => ticks(range.value.min, range.value.max, size.value.height / 50))
const last = computed(() => samples.value.length - 1)
const line = computed(() => linePath(samples.value, 0, last.value, scales.value))
const area = computed(() => linePath(samples.value, 0, last.value, scales.value, base.value))

const marks = computed(() => {
  const { x } = scales.value
  let labelEnd = -Infinity
  return props.scored.sections.map((s, i) => {
    const x0 = x(s.startDist)
    const x1 = x(s.endDist)
    const mid = (x0 + x1) / 2
    const selected = s.id === props.selectedId
    // Numbers that would touch are skipped; the list carries them all.
    const labelled = selected || mid - labelEnd >= 22
    if (labelled) labelEnd = mid
    const hit = Math.max(24, x1 - x0)
    return {
      s, n: i + 1, mid, selected, labelled, hitX: mid - hit / 2, hit,
      runs: levelRuns(props.scored.levels, s.start, s.end).map((r) => ({
        level: r.level,
        line: linePath(samples.value, r.from, r.to, scales.value),
        area: linePath(samples.value, r.from, r.to, scales.value, base.value),
        width: LEVEL_WIDTH[r.level as Level] * 2.6,
        color: LEVEL_COLORS[r.level as Level],
      })),
    }
  })
})
/** The selected mark is drawn last, above its neighbours. */
const drawn = computed(() => [...marks.value].sort((a, b) => Number(a.selected) - Number(b.selected)))

/** Marks that would overlap are skipped; the equipment list carries them all. */
const equipment = computed(() => {
  let end = -Infinity
  return equipmentStretches(samples.value, props.trek.metrics).flatMap((e) => {
    const index = nearestSample(samples.value, (e.startDist + e.endDist) / 2)
    const pin = pinAt(samples.value, index, scales.value, { top: TOP - 2, bottom: base.value - 1 })
    if (!pin || pin.x - end < 21) return []
    end = pin.x
    return [{ kind: e.kind, index, label: `${t(`equipment.${e.kind}`)}, ${place(e)}`, ...pin }]
  })
})

const cursor = computed(() => {
  const i = props.hovered
  const s = i == null ? undefined : samples.value[i]
  if (i == null || !s || !size.value.width) return null
  return { i, s, x: scales.value.x(s.dist), y: scales.value.y(s.ele), level: props.scored.levels[i] ?? 0 }
})
const cursorText = computed(() => {
  const c = cursor.value
  return c ? `km ${km(c.s.dist)}, ${metres(c.s.ele)}, ${level(c.level)}` : ''
})

function onMove(e: PointerEvent) {
  const rect = box.value!.getBoundingClientRect()
  const ratio = (e.clientX - rect.left - LEFT) / (size.value.width - LEFT - RIGHT)
  emit('hover', nearestSample(samples.value, Math.min(1, Math.max(0, ratio)) * total.value))
}
</script>

<template>
  <div ref="box" class="relative" :style="fixed && { width: `${fixed.width}px`, height: `${fixed.height}px` }">
    <input
      v-if="!fixed" type="range" class="cursor-input" min="0" :max="last" :value="hovered ?? 0"
      :aria-label="t('detail.cursor')" :aria-valuetext="cursorText || undefined"
      @focus="emit('hover', hovered ?? 0)" @blur="emit('hover', null)"
      @input="emit('hover', Number(($event.target as HTMLInputElement).value))"
    />
    <svg
      v-if="size.width > 100" :width="size.width" :height="size.height" class="absolute inset-0 block" role="group"
      :aria-label="t('detail.profile', { length: length(trek.stats.length), min: metres(trek.stats.minEle), max: metres(trek.stats.maxEle) })"
      @pointermove="!fixed && onMove($event)" @pointerleave="emit('hover', null)"
    >
      <defs>
        <!-- Denser hatching for harder levels: readable without colour. -->
        <pattern v-for="l in ([1, 2, 3, 4] as const)" :id="`${uid}-${l}`" :key="l" :width="12 - l * 2" :height="12 - l * 2" patternUnits="userSpaceOnUse" :patternTransform="`rotate(${l % 2 ? 45 : -45})`">
          <rect width="12" height="12" :fill="LEVEL_COLORS[l]" fill-opacity="0.22" />
          <path d="M0 0V12" :stroke="LEVEL_COLORS[l]" stroke-width="3" />
        </pattern>
      </defs>

      <g class="axis" aria-hidden="true">
        <template v-for="e in yTicks" :key="e">
          <line :x1="LEFT" :x2="size.width - RIGHT" :y1="scales.y(e)" :y2="scales.y(e)" />
          <text :x="LEFT - 8" :y="scales.y(e) + 4" text-anchor="end">{{ metres(e) }}</text>
        </template>
        <text v-for="(d, i) in xTicks" :key="d" :x="scales.x(d * 1000)" :y="size.height - 5" text-anchor="middle">{{ i ? plain(d) : `${plain(d)} km` }}</text>
      </g>
      <path :d="area" fill="#e3e9e0" />
      <path :d="line" fill="none" stroke="#12343b" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" />

      <g
        v-for="m in drawn" :key="m.s.id" class="mark" :class="{ selected: m.selected }"
        :role="fixed ? undefined : 'button'" :tabindex="fixed ? undefined : 0" :aria-pressed="fixed ? undefined : m.selected"
        :aria-label="t('detail.sectionLabel', { n: m.n, level: level(m.s.level), from: km(m.s.startDist), to: km(m.s.endDist) })"
        @click="emit('select', m.s.id)" @keydown.enter="emit('select', m.s.id)" @keydown.space.prevent="emit('select', m.s.id)"
      >
        <path v-for="(r, i) in m.runs" :key="`a${i}`" :d="r.area" :fill="`url(#${uid}-${r.level})`" />
        <path v-for="(r, i) in m.runs" :key="`c${i}`" :d="r.line" class="line" stroke="#12343b" :stroke-width="r.width + 2.5" />
        <path v-for="(r, i) in m.runs" :key="`l${i}`" :d="r.line" class="line" :stroke="r.color" :stroke-width="r.width" />
        <template v-if="m.labelled">
          <rect class="badge" :x="m.mid - 10" y="2" width="20" height="20" rx="5" />
          <text class="number" :x="m.mid" y="16" text-anchor="middle">{{ m.n }}</text>
        </template>
        <rect class="hit" :x="m.hitX" y="0" :width="m.hit" :height="base" rx="5" />
      </g>

      <g v-if="cursor" pointer-events="none">
        <line :x1="cursor.x" :x2="cursor.x" :y1="TOP" :y2="base" stroke="#12343b" stroke-width="1" />
        <circle :cx="cursor.x" :cy="cursor.y" r="5" fill="#12343b" stroke="#ffffff" stroke-width="2" />
      </g>
      <!-- After the cursor, whose line would cross the icons -->
      <g
        v-for="e in equipment" :key="e.x" class="pin" :aria-hidden="fixed ? true : undefined"
        :role="fixed ? undefined : 'button'" :tabindex="fixed ? undefined : 0" :aria-label="fixed ? undefined : e.label"
        @click="emit('visit', e.index)" @keydown.enter="emit('visit', e.index)" @keydown.space.prevent="emit('visit', e.index)"
        @focus="emit('hover', e.index)" @blur="emit('hover', null)"
      >
        <title v-if="!fixed">{{ e.label }}</title>
        <rect class="hit" :x="e.x - PIN / 2 - 4" :y="e.top - 4" :width="PIN + 8" :height="PIN + 8" rx="5" />
        <path class="pin-box" :d="e.path" />
        <path :d="EQUIPMENT_ICONS[e.kind]" :transform="`translate(${e.x - 6.6} ${e.top + 2.4}) scale(0.55)`" fill="none" stroke="#12343b" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" />
      </g>
    </svg>
    <p
      v-if="cursor" class="pointer-events-none absolute top-6 rounded-md bg-ink px-2.5 py-1 text-sm whitespace-nowrap text-white" aria-hidden="true"
      :style="cursor.x > size.width / 2 ? { right: `${size.width - cursor.x + 10}px` } : { left: `${cursor.x + 10}px` }"
    >
      <b>{{ metres(cursor.s.ele) }}</b> km {{ km(cursor.s.dist) }}<template v-if="cursor.level"><br />{{ level(cursor.level) }}</template>
    </p>
  </div>
</template>

<style scoped>
.axis line { stroke: rgb(18 52 59 / 0.15); }
.axis text { fill: var(--color-ink-soft); font-size: 12px; }
.mark { cursor: pointer; outline: none; }
.hit { fill: transparent; }
.line { fill: none; stroke-linecap: round; stroke-linejoin: round; }
.mark:hover .hit { fill: rgb(18 52 59 / 0.07); }
.mark:focus-visible .hit { stroke: var(--color-primary-dark); stroke-width: 3; }
.pin { cursor: pointer; outline: none; }
.pin-box { fill: var(--color-panel); stroke: var(--color-ink); stroke-width: 1.2; stroke-linejoin: round; }
.pin:hover .pin-box { fill: var(--color-ground); stroke: var(--color-primary-dark); stroke-width: 2; }
.pin:focus-visible .hit { stroke: var(--color-primary-dark); stroke-width: 3; }
.badge { fill: var(--color-panel); stroke: var(--color-ink); stroke-width: 1.5; }
.number { fill: var(--color-ink); font-size: 12px; font-weight: 700; }
.selected .badge { fill: var(--color-primary); stroke: var(--color-primary); }
.selected .number { fill: #fff; }
.cursor-input { position: absolute; inset: auto 0 0; height: 1px; opacity: 0; pointer-events: none; }
.cursor-input:focus-visible + svg { outline: 3px solid var(--color-primary-dark); outline-offset: 2px; border-radius: var(--radius); }
</style>

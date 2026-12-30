<script setup lang="ts">
import { computed } from 'vue'
import type { Level, Section } from '@/core/types'
import { useFormat } from '@/i18n/format'
import { useTrek } from '@/stores/trek'
import LevelMark from './LevelMark.vue'

/**
 * Label of one section on the map: every criterion once chosen, otherwise the main one. The compact one only
 * has a number and a level, and may stand for the sections `n` to `last`.
 */
const props = defineProps<{ section: Section; n: number; last?: number; level?: Level; selected?: boolean; compact?: boolean; /** Leaves room for the walk button. */ walkable?: boolean }>()
const store = useTrek()
const { t, km, metres, length, level, criterion } = useFormat()
const number = computed(() => (props.last && props.last > props.n ? t('map.group', { from: props.n, to: props.last }) : props.n))
</script>

<template>
  <span class="label" :class="{ selected, compact, walkable }">
    <span class="number">{{ number }}</span>
    <span v-if="selected" class="min-w-0">
      <b class="flex items-center gap-1.5 text-sm">{{ level(section.level) }}<LevelMark :level="section.level" /></b>
      <span v-for="r in section.reasons" :key="r.factor" class="block font-semibold first-letter:uppercase">{{ criterion(r, true) }}</span>
      <span class="block">{{ t('map.facts', { km: km(section.startDist), length: length(section.length), altitude: metres(store.analysis!.samples[section.peak]!.ele) }) }}</span>
    </span>
    <LevelMark v-else-if="compact" :level="props.level ?? section.level" />
    <template v-else>
      <LevelMark :level="section.level" /><b>{{ section.reasons[0] ? criterion(section.reasons[0]) : level(section.level) }}</b>
    </template>
  </span>
</template>

<style scoped>
.label {
  display: flex;
  align-items: center;
  gap: 0.375rem;
  width: max-content;
  max-width: 14.5rem;
  padding: 0.1875rem 0.5rem 0.1875rem 0.1875rem;
  border: 1.5px solid var(--color-ink);
  border-radius: var(--radius);
  background: var(--color-panel);
  font-size: 0.75rem;
  line-height: 1.35;
  text-align: left;
}
.compact { justify-content: center; gap: 0.25rem; width: 100%; height: 100%; padding: 0; }
.selected { align-items: flex-start; gap: 0.5rem; padding: 0.375rem 0.625rem 0.375rem 0.375rem; border-color: var(--color-primary); border-width: 2px; font-size: 0.8125rem; }
.number { flex: none; min-width: 1.25rem; height: 1.25rem; border-radius: 3px; font-weight: 700; line-height: 1.25rem; text-align: center; }
.compact .number { min-width: 0; white-space: nowrap; }
.walkable { min-height: 3.25rem; max-width: 17.25rem; padding-right: 3.5rem; }
.selected .number { background: var(--color-primary); color: #fff; }
</style>
